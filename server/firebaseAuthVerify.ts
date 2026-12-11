import { createVerify } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SECURE_TOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface FirebaseConfigFile {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): { projectId: string; databaseId: string } {
  try {
    const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseConfigFile;
    const projectId =
      parsed.projectId && parsed.projectId !== 'remixed-project-id'
        ? parsed.projectId.trim()
        : (process.env.FIREBASE_PROJECT_ID || '').trim();
    const databaseId =
      parsed.firestoreDatabaseId && parsed.firestoreDatabaseId.trim()
        ? parsed.firestoreDatabaseId.trim()
        : (process.env.FIRESTORE_DATABASE_ID || '(default)').trim();
    return { projectId, databaseId };
  } catch {
    return {
      projectId: (process.env.FIREBASE_PROJECT_ID || '').trim(),
      databaseId: (process.env.FIRESTORE_DATABASE_ID || '(default)').trim(),
    };
  }
}

let cachedCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return 3600;
  const val = Number(match[1]);
  return Number.isFinite(val) && val > 60 ? val : 3600;
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCertsExpiresAt > now && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const res = await fetch(SECURE_TOKEN_CERTS_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Gagal mengambil sertifikat verifikasi Google (HTTP ${res.status}).`);
  }
  const json = (await res.json()) as Record<string, string>;
  const maxAgeSec = parseMaxAgeSeconds(res.headers.get('cache-control'));
  cachedCerts = json;
  cachedCertsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

export interface VerifiedFirebaseGmailClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
}

export interface VerifiedCloudStaffProfile {
  id: string;
  firebaseUid: string;
  email: string;
  displayName: string;
  role: 'OWNER' | 'ADMIN' | 'QC_INSPECTOR' | 'TECHNICIAN';
  slotCode: string;
  linkedTechnicianId: string | null;
  hasPin: boolean;
  pinUpdatedAt: number | null;
  active: boolean;
  createdAt?: number;
  updatedAt?: number;
}

type FirestoreRestValue = {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  nullValue?: unknown;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
};

export function decodeFirestoreRestValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue ?? '';
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) {
    const n = Number(val.integerValue);
    return Number.isFinite(n) ? n : null;
  }
  if ('doubleValue' in val) {
    const n = Number(val.doubleValue);
    return Number.isFinite(n) ? n : null;
  }
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values;
    return Array.isArray(arr) ? arr.map((item) => decodeFirestoreRestValue(item)) : [];
  }
  if ('mapValue' in val) {
    return parseFirestoreRestFields(val.mapValue?.fields);
  }
  return undefined;
}

export function parseFirestoreRestFields(
  fields?: Record<string, FirestoreRestValue>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreRestValue(v);
  }
  return out;
}

function normalizeCloudRole(
  rawRole: unknown
): 'OWNER' | 'ADMIN' | 'QC_INSPECTOR' | 'TECHNICIAN' {
  if (
    rawRole === 'OWNER' ||
    rawRole === 'ADMIN' ||
    rawRole === 'QC_INSPECTOR' ||
    rawRole === 'TECHNICIAN'
  ) {
    return rawRole;
  }
  return 'TECHNICIAN';
}

function defaultSlotForRole(role: 'OWNER' | 'ADMIN' | 'QC_INSPECTOR' | 'TECHNICIAN'): string {
  if (role === 'OWNER') return 'OWNER';
  if (role === 'ADMIN') return 'ADMIN';
  if (role === 'QC_INSPECTOR') return 'QC';
  return 'TEK';
}

export async function lookupVerifiedStaffInFirestore(
  idToken: string,
  verifiedEmail: string,
  verifiedUid: string,
  workshopId: string,
  fallbackDisplayName?: string
): Promise<VerifiedCloudStaffProfile | null> {
  const { projectId, databaseId } = loadFirebaseConfig();
  const cleanEmail = (verifiedEmail ?? '').trim().toLowerCase();
  const cleanUid = (verifiedUid ?? '').trim();
  const cleanWorkshop = (workshopId ?? '').trim();
  const cleanToken = (idToken ?? '').trim();

  if (!projectId || !databaseId || !cleanEmail || !cleanUid || !cleanWorkshop || !cleanToken) {
    return null;
  }

  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents`;
  const workshopDocPath = `workshops/${encodeURIComponent(cleanWorkshop)}`;
  const authHeaders = {
    Authorization: `Bearer ${cleanToken}`,
    Accept: 'application/json',
  };

  let grantData: Record<string, unknown> | null = null;
  let memberData: Record<string, unknown> | null = null;
  let inviteData: Record<string, unknown> | null = null;

  try {
    const [grantRes, memberQueryRes, invitesDocRes] = await Promise.all([
      fetch(`${baseUrl}/${workshopDocPath}/staffAccess/${encodeURIComponent(cleanUid)}`, {
        method: 'GET',
        headers: authHeaders,
        signal: AbortSignal.timeout(4500),
      }).catch(() => null),
      fetch(`${baseUrl}/${workshopDocPath}:runQuery`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'members' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'email' },
                op: 'EQUAL',
                value: { stringValue: cleanEmail },
              },
            },
            limit: 1,
          },
        }),
        signal: AbortSignal.timeout(4500),
      }).catch(() => null),
      fetch(`${baseUrl}/${workshopDocPath}/configDocs/invites`, {
        method: 'GET',
        headers: authHeaders,
        signal: AbortSignal.timeout(4500),
      }).catch(() => null),
    ]);

    if (grantRes && grantRes.ok) {
      const json = (await grantRes.json()) as { fields?: Record<string, FirestoreRestValue> };
      if (json.fields) {
        grantData = parseFirestoreRestFields(json.fields);
      }
    }

    if (memberQueryRes && memberQueryRes.ok) {
      const rows = (await memberQueryRes.json()) as Array<{
        document?: { fields?: Record<string, FirestoreRestValue> };
      }>;
      const firstDoc = Array.isArray(rows) ? rows.find((r) => r?.document?.fields) : undefined;
      if (firstDoc?.document?.fields) {
        memberData = parseFirestoreRestFields(firstDoc.document.fields);
      }
    }

    if (invitesDocRes && invitesDocRes.ok) {
      const json = (await invitesDocRes.json()) as { fields?: Record<string, FirestoreRestValue> };
      if (json.fields) {
        const parsedDoc = parseFirestoreRestFields(json.fields);
        const itemsList = Array.isArray(parsedDoc.itemsList) ? parsedDoc.itemsList : [];
        const matchedInvite = itemsList.find((item) => {
          if (!item || typeof item !== 'object') return false;
          const rec = item as Record<string, unknown>;
          const invEmail = typeof rec.email === 'string' ? rec.email.trim().toLowerCase() : '';
          return invEmail === cleanEmail && rec.active !== false;
        }) as Record<string, unknown> | undefined;
        if (matchedInvite) {
          inviteData = matchedInvite;
        }
      }
    }
  } catch {
    return null;
  }

  if (grantData && grantData.active === false && !memberData && !inviteData) {
    return null;
  }
  if (memberData && memberData.active === false && !inviteData) {
    return null;
  }

  if (memberData && memberData.active === true) {
    const role = normalizeCloudRole(grantData?.role ?? memberData.role);
    const id = String(memberData.id || grantData?.memberId || '').trim();
    if (!id) return null;
    return {
      id,
      firebaseUid: cleanUid,
      email: cleanEmail,
      displayName: String(memberData.displayName || fallbackDisplayName || cleanEmail.split('@')[0] || 'Staff').trim(),
      role,
      slotCode: String(memberData.slotCode || defaultSlotForRole(role)).trim(),
      linkedTechnicianId:
        typeof memberData.linkedTechnicianId === 'string' && memberData.linkedTechnicianId.trim()
          ? memberData.linkedTechnicianId.trim()
          : null,
      hasPin: Boolean(memberData.hasPin),
      pinUpdatedAt: typeof memberData.pinUpdatedAt === 'number' ? memberData.pinUpdatedAt : null,
      active: true,
      createdAt: typeof memberData.recordCreatedAt === 'number' ? memberData.recordCreatedAt : undefined,
      updatedAt: typeof memberData.recordUpdatedAt === 'number' ? memberData.recordUpdatedAt : undefined,
    };
  }

  if (grantData && grantData.active === true) {
    const role = normalizeCloudRole(grantData.role);
    const id = String(grantData.memberId || '').trim();
    if (!id) return null;
    return {
      id,
      firebaseUid: cleanUid,
      email: cleanEmail,
      displayName: (fallbackDisplayName || cleanEmail.split('@')[0] || 'Staff Workshop').trim(),
      role,
      slotCode: defaultSlotForRole(role),
      linkedTechnicianId: null,
      hasPin: false,
      pinUpdatedAt: null,
      active: true,
    };
  }

  if (inviteData) {
    const role = normalizeCloudRole(inviteData.role);
    const claimedId =
      typeof inviteData.claimedByUid === 'string' && inviteData.claimedByUid.trim()
        ? inviteData.claimedByUid.trim()
        : '';
    const invId = typeof inviteData.id === 'string' && inviteData.id.trim() ? inviteData.id.trim() : 'inv';
    const id = claimedId || `acc_${invId.replace(/^inv_?/, '')}`;
    return {
      id,
      firebaseUid: cleanUid,
      email: cleanEmail,
      displayName: String(
        inviteData.displayName || fallbackDisplayName || cleanEmail.split('@')[0] || 'Staff Workshop'
      ).trim(),
      role,
      slotCode: String(inviteData.slotCode || defaultSlotForRole(role)).trim(),
      linkedTechnicianId:
        typeof inviteData.linkedTechnicianId === 'string' && inviteData.linkedTechnicianId.trim()
          ? inviteData.linkedTechnicianId.trim()
          : null,
      hasPin: false,
      pinUpdatedAt: null,
      active: true,
    };
  }

  return null;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const jsonText = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(jsonText) as T;
}

export async function verifyFirebaseGoogleIdToken(idToken: string): Promise<VerifiedFirebaseGmailClaims> {
  const { projectId } = loadFirebaseConfig();
  if (!projectId) {
    throw new Error('Konfigurasi Firebase projectId belum tersedia di server.');
  }

  const trimmed = (idToken ?? '').trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    throw new Error('Format token autentikasi Google tidak valid.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Algoritma atau key ID token Google tidak valid.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Sertifikat penandatangan Google tidak ditemukan. Silakan login ulang dengan Gmail.');
  }

  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = Buffer.from(signatureB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const isValidSig = verifier.verify(certPem, sigBuf);
  if (!isValidSig) {
    throw new Error('Tanda tangan token Google tidak valid.');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Audience token Google tidak sesuai dengan aplikasi ini.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Issuer token Google tidak valid.');
  }
  if (!payload.sub || payload.sub.length > 128) {
    throw new Error('Identitas pengguna Google tidak valid.');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Sesi koneksi Gmail telah kedaluwarsa. Silakan hubungkan ulang akun Gmail Anda.');
  }
  if (payload.iat && payload.iat > nowSec + 300) {
    throw new Error('Waktu penerbitan token Google tidak valid.');
  }
  if (payload.auth_time && payload.auth_time > nowSec + 300) {
    throw new Error('Waktu autentikasi Google tidak valid.');
  }

  const email = (payload.email ?? '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error('Akun Google yang terhubung tidak memiliki alamat email.');
  }
  if (payload.email_verified === false) {
    throw new Error('Alamat email Gmail Anda belum terverifikasi oleh Google.');
  }

  return {
    uid: payload.sub,
    email,
    emailVerified: Boolean(payload.email_verified),
    name: payload.name,
    picture: payload.picture,
  };
}
