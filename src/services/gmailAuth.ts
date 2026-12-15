import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);

export type GmailAuthSource = 'FIREBASE_GOOGLE' | 'ANDROID_ACCOUNT' | null;

export interface ConnectedGmailState {
  connected: boolean;
  email: string | null;
  displayName: string | null;
  photoUrl: string | null;
  source: GmailAuthSource;
  checking: boolean;
}

export interface AndroidDeviceAccountProof {
  email: string;
  accountType: string;
  packageName: string;
}

export interface GmailLoginProof {
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  source: Exclude<GmailAuthSource, null>;
  idToken?: string;
  androidDeviceAccount?: AndroidDeviceAccountProof;
}

interface AndroidGoogleAuthBridgeApi {
  isSupported?: () => boolean;
  getConnectedAccount?: () => string;
  choosePhoneGoogleAccount?: () => void;
  disconnectAccount?: () => string;
}

interface NativeAndroidAuthCallbackPayload {
  ok?: boolean;
  cancelled?: boolean;
  email?: string;
  accountType?: string;
  packageName?: string;
  error?: string;
}

declare global {
  interface Window {
    __RESHOES_GOOGLE_AUTH_BRIDGE__?: AndroidGoogleAuthBridgeApi;
    __RESHOES_ON_ANDROID_GOOGLE_AUTH__?: (payload: NativeAndroidAuthCallbackPayload) => void;
    __RESHOES_NATIVE_APK__?: boolean;
  }
}

export function isAndroidGoogleBridgeAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.__RESHOES_GOOGLE_AUTH_BRIDGE__?.choosePhoneGoogleAccount);
}

function readAndroidConnectedAccount(): ConnectedGmailState | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.__RESHOES_GOOGLE_AUTH_BRIDGE__;
  if (!bridge?.getConnectedAccount) return null;
  try {
    const parsed = JSON.parse(bridge.getConnectedAccount()) as {
      connected?: boolean;
      email?: string;
    };
    const email = (parsed.email ?? '').trim().toLowerCase();
    if (parsed.connected && email) {
      return {
        connected: true,
        email,
        displayName: email.split('@')[0] || email,
        photoUrl: null,
        source: 'ANDROID_ACCOUNT',
        checking: false,
      };
    }
  } catch {
    // Ignore malformed bridge state
  }
  return {
    connected: false,
    email: null,
    displayName: null,
    photoUrl: null,
    source: null,
    checking: false,
  };
}

function userToGmailState(user: User | null): ConnectedGmailState {
  if (!user || !user.email) {
    return {
      connected: false,
      email: null,
      displayName: null,
      photoUrl: null,
      source: null,
      checking: false,
    };
  }
  return {
    connected: true,
    email: user.email.trim().toLowerCase(),
    displayName: user.displayName ?? user.email,
    photoUrl: user.photoURL ?? null,
    source: 'FIREBASE_GOOGLE',
    checking: false,
  };
}

export function subscribeGmailAuthState(listener: (state: ConnectedGmailState) => void): () => void {
  if (isAndroidGoogleBridgeAvailable()) {
    listener(
      readAndroidConnectedAccount() ?? {
        connected: false,
        email: null,
        displayName: null,
        photoUrl: null,
        source: null,
        checking: false,
      }
    );
    return () => undefined;
  }

  return onAuthStateChanged(firebaseAuth, (user) => {
    listener(userToGmailState(user));
  });
}

function pickAndroidPhoneGoogleAccount(): Promise<GmailLoginProof> {
  return new Promise((resolve, reject) => {
    const bridge = typeof window !== 'undefined' ? window.__RESHOES_GOOGLE_AUTH_BRIDGE__ : undefined;
    if (!bridge?.choosePhoneGoogleAccount) {
      reject(new Error('Pemilih akun Gmail Android tidak tersedia pada perangkat ini.'));
      return;
    }

    const timeout = window.setTimeout(() => {
      window.__RESHOES_ON_ANDROID_GOOGLE_AUTH__ = undefined;
      reject(new Error('Waktu memilih akun Gmail di HP habis. Silakan coba lagi.'));
    }, 90_000);

    window.__RESHOES_ON_ANDROID_GOOGLE_AUTH__ = (payload) => {
      window.clearTimeout(timeout);
      window.__RESHOES_ON_ANDROID_GOOGLE_AUTH__ = undefined;
      if (!payload?.ok || !payload.email) {
        reject(new Error(payload?.error || 'Gagal terhubung ke akun Gmail di HP.'));
        return;
      }
      const cleanEmail = payload.email.trim().toLowerCase();
      resolve({
        email: cleanEmail,
        displayName: cleanEmail.split('@')[0] || cleanEmail,
        photoUrl: null,
        source: 'ANDROID_ACCOUNT',
        androidDeviceAccount: {
          email: cleanEmail,
          accountType: payload.accountType || 'com.google',
          packageName: payload.packageName || 'com.reshoes.technician',
        },
      });
    };

    bridge.choosePhoneGoogleAccount();
  });
}

function formatGoogleSignInError(err: unknown): Error {
  const code = (err as { code?: string })?.code ?? '';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  if (code === 'auth/unauthorized-domain') {
    return new Error(
      `Domain aplikasi (${host || 'ini'}) belum terdaftar di Authorized Domains Firebase Auth (${firebaseConfig.projectId}).`
    );
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error('Provider login Google belum diaktifkan di Firebase Authentication project ini.');
  }
  if (code === 'auth/configuration-not-found' || code === 'auth/invalid-api-key') {
    return new Error('Konfigurasi Firebase Auth tidak valid atau belum lengkap pada project ini.');
  }
  if (code === 'auth/internal-error') {
    return new Error('Terjadi kesalahan internal Firebase Auth. Pastikan popup & cookie pihak ketiga diizinkan lalu coba lagi.');
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error('Popup login akun Gmail ditutup sebelum selesai.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error('Browser memblokir jendela login Google. Izinkan popup untuk aplikasi ini lalu coba lagi.');
  }
  if (code === 'auth/network-request-failed') {
    return new Error('Koneksi internet diperlukan untuk menghubungkan akun Gmail.');
  }
  if (code === 'auth/access-denied' || (err instanceof Error && /access_denied|verifikasi|verification/i.test(err.message))) {
    return new Error(
      `Akses login Google ditolak untuk akun tersebut. Pastikan akun Gmail Anda sudah diizinkan (Test Users / Publikasi) di Google Cloud Console project ${firebaseConfig.projectId}.`
    );
  }
  if (err instanceof Error) return err;
  return new Error('Gagal menghubungkan akun Gmail di perangkat.');
}

export function getJwtRemainingMs(token: string): number | null {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.trim().split('.');
    let payloadSeg: string | null = null;
    if (parts.length === 3) {
      payloadSeg = parts[1] ?? null;
    } else if (parts.length === 2) {
      payloadSeg = parts[0] ?? null;
    }
    if (!payloadSeg) return null;
    const base64 = payloadSeg.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const payload = JSON.parse(json) as { exp?: number };
    if (!payload.exp || typeof payload.exp !== 'number') return null;
    const expMs = payload.exp < 1e12 ? payload.exp * 1000 : payload.exp;
    return Math.max(0, expMs - Date.now());
  } catch {
    return null;
  }
}

export async function getCurrentFirebaseTokenRemainingMs(): Promise<number | null> {
  if (isAndroidGoogleBridgeAvailable()) return null;
  try {
    const user = firebaseAuth.currentUser;
    if (!user) return null;
    const token = await user.getIdToken(false);
    if (!token) return null;
    return getJwtRemainingMs(token);
  } catch {
    return null;
  }
}

function isJwtExpiringSoon(jwt: string, bufferSeconds = 300): boolean {
  const remaining = getJwtRemainingMs(jwt);
  if (remaining === null) return true;
  return remaining <= bufferSeconds * 1000;
}

export async function getCurrentGmailLoginProof(forceRefresh = false): Promise<GmailLoginProof | null> {
  if (isAndroidGoogleBridgeAvailable()) {
    const state = readAndroidConnectedAccount();
    if (!state?.connected || !state.email) return null;
    return {
      email: state.email,
      displayName: state.displayName,
      photoUrl: null,
      source: 'ANDROID_ACCOUNT',
      androidDeviceAccount: {
        email: state.email,
        accountType: 'com.google',
        packageName: 'com.reshoes.technician',
      },
    };
  }

  try {
    if (typeof (firebaseAuth as { authStateReady?: () => Promise<void> }).authStateReady === 'function') {
      await firebaseAuth.authStateReady();
    }
  } catch {
    // Ignore authStateReady errors
  }

  const user = firebaseAuth.currentUser;
  if (!user || !user.email) return null;

  let idToken: string;
  try {
    if (forceRefresh) {
      idToken = await user.getIdToken(true);
    } else {
      idToken = await user.getIdToken(false);
      if (!idToken || isJwtExpiringSoon(idToken, 300)) {
        idToken = await user.getIdToken(true);
      }
    }
  } catch {
    try {
      idToken = await user.getIdToken(false);
    } catch {
      return null;
    }
  }
  if (!idToken) return null;

  return {
    email: user.email.trim().toLowerCase(),
    displayName: user.displayName ?? user.email,
    photoUrl: user.photoURL ?? null,
    source: 'FIREBASE_GOOGLE',
    idToken,
  };
}

export async function connectPhoneGmailAccount(forcePrompt = true): Promise<GmailLoginProof> {
  if (!forcePrompt) {
    const existing = await getCurrentGmailLoginProof(true);
    if (existing) return existing;
  }

  if (isAndroidGoogleBridgeAvailable()) {
    return pickAndroidPhoneGoogleAccount();
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/userinfo.email');
    provider.addScope('https://www.googleapis.com/auth/userinfo.profile');
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(firebaseAuth, provider);
    const email = result.user.email?.trim().toLowerCase();
    if (!email) {
      throw new Error('Akun Google yang dipilih tidak memiliki alamat email.');
    }
    const idToken = await result.user.getIdToken(true);
    return {
      email,
      displayName: result.user.displayName ?? email,
      photoUrl: result.user.photoURL ?? null,
      source: 'FIREBASE_GOOGLE',
      idToken,
    };
  } catch (err) {
    throw formatGoogleSignInError(err);
  }
}

export async function disconnectPhoneGmailAccount(): Promise<void> {
  if (isAndroidGoogleBridgeAvailable()) {
    try {
      window.__RESHOES_GOOGLE_AUTH_BRIDGE__?.disconnectAccount?.();
    } catch {
      // Ignore
    }
    return;
  }
  await signOut(firebaseAuth);
}
