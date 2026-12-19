import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';

export const PRODUCTION_APP_URL = 'https://reshoesbanjarbaru.ai.studio';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isNativeApkShell(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return (
    host === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:' ||
    Boolean((window as unknown as { __RESHOES_NATIVE_APK__?: boolean }).__RESHOES_NATIVE_APK__)
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      isNativeApkShell() ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });
  const [isIOS] = useState(() => {
    if (typeof window === 'undefined') return false;
    return /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
  });
  const [isInIframe] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const syncStandalone = () => {
      const standalone =
        isNativeApkShell() ||
        mediaQuery.matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standalone);
    };
    syncStandalone();

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    mediaQuery.addEventListener?.('change', syncStandalone);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mediaQuery.removeEventListener?.('change', syncStandalone);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isInIframe,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-4 left-4 z-[90] flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-xl"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Mode Offline — Menggunakan data lokal sementara</span>
    </div>
  );
};

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'hero' | 'drawer';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(PRODUCTION_APP_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = PRODUCTION_APP_URL;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
      return;
    }
    setShowGuide(true);
  };

  let buttonClassName: string;
  let label = isInstallable ? 'Install App' : 'Pasang App';

  if (variant === 'header') {
    buttonClassName =
      'inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--brand-gold)]/50 bg-[var(--brand-gold)] px-2.5 py-1 text-[11px] font-extrabold text-[#101C28] shadow-sm transition hover:opacity-90';
  } else if (variant === 'sidebar') {
    buttonClassName =
      'mb-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#E5B339] px-3 py-2 text-xs font-extrabold text-[#101C28] shadow-sm transition hover:opacity-90';
    label = isInstallable ? 'Install Aplikasi' : 'Pasang ke HP / Desktop';
  } else if (variant === 'drawer') {
    buttonClassName =
      'flex w-full items-center justify-center gap-2 rounded-xl bg-[#E5B339] py-2 text-xs font-extrabold text-[#101C28] transition hover:opacity-90';
    label = isInstallable ? 'Install Aplikasi' : 'Pasang ke Layar Utama';
  } else {
    buttonClassName =
      'inline-flex items-center gap-1.5 rounded-xl bg-[#E5B339] px-3 py-2 text-xs font-extrabold text-[#101C28] shadow-md transition hover:opacity-90';
    label = isInstallable ? 'Install App' : 'Pasang App';
  }

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClassName}>
        {isIOS && !isInstallable ? (
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <Download className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>{label}</span>
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5 text-[var(--text-primary)] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/pwa-192x192.png"
                    alt="ReShoes Banjarbaru"
                    className="h-10 w-10 rounded-xl border border-[var(--border-default)] object-cover"
                  />
                  <div>
                    <h3 className="text-sm font-extrabold">Pasang Aplikasi ReShoes Banjarbaru</h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Server resmi tertanam otomatis
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)]"
                  aria-label="Tutup panduan instalasi"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                  Link Aplikasi &amp; Server Tertanam
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={PRODUCTION_APP_URL}
                    className="font-mono-num min-w-0 flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#E5B339] px-2.5 py-1.5 text-[11px] font-extrabold text-[#101C28]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Disalin' : 'Salin'}
                  </button>
                </div>
              </div>

              {isIOS ? (
                <div className="mt-4 space-y-2 text-xs text-[var(--text-secondary)]">
                  <div className="font-bold text-[var(--text-primary)]">Langkah untuk iPhone / iPad (Safari):</div>
                  <ol className="list-decimal space-y-1.5 pl-4">
                    <li>
                      Buka <span className="font-semibold text-[var(--text-primary)]">{PRODUCTION_APP_URL}</span> di{' '}
                      <strong>Safari</strong>.
                    </li>
                    <li>
                      Ketuk tombol <strong className="inline-flex items-center gap-0.5"><Share className="h-3 w-3" /> Bagikan (Share)</strong> di toolbar bawah.
                    </li>
                    <li>
                      Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>, lalu ketuk{' '}
                      <strong>Tambah</strong>.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="mt-4 space-y-2 text-xs text-[var(--text-secondary)]">
                  <div className="font-bold text-[var(--text-primary)]">Langkah untuk Android / Desktop (Chrome / Edge):</div>
                  <ol className="list-decimal space-y-1.5 pl-4">
                    {isInIframe && (
                      <li>
                        Salin dan buka link{' '}
                        <span className="font-semibold text-[var(--text-primary)]">{PRODUCTION_APP_URL}</span> di tab
                        browser baru (Chrome/Edge).
                      </li>
                    )}
                    <li>
                      Buka menu browser (ikon <strong>⋮</strong> di Android atau ikon instal di kanan address bar
                      desktop).
                    </li>
                    <li>
                      Pilih <strong>Install aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
                    </li>
                  </ol>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] py-2 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]"
              >
                Mengerti
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
