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
}

function loadFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseConfigFile;
    if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
      return parsed.projectId.trim();
    }
  } catch {
    // Fallback to env var if file is unavailable
  }
  return (process.env.FIREBASE_PROJECT_ID || '').trim();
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

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const jsonText = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(jsonText) as T;
}

export async function verifyFirebaseGoogleIdToken(idToken: string): Promise<VerifiedFirebaseGmailClaims> {
  const projectId = loadFirebaseProjectId();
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
