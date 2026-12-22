import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';

const PublicOrderTrackingScreen = lazy(() =>
  import('./screens/PublicOrderTrackingScreen').then((m) => ({
    default: m.PublicOrderTrackingScreen,
  }))
);

const PublicPartnerPortalScreen = lazy(() =>
  import('./screens/PublicPartnerPortalScreen').then((m) => ({
    default: m.PublicPartnerPortalScreen,
  }))
);

const trackOrderParam = (() => {
  if (typeof window === 'undefined') return '';
  const fromQuery = (new URLSearchParams(window.location.search).get('track') ?? '').trim();
  if (fromQuery) return fromQuery;
  const pathMatch = window.location.pathname.match(/^\/track\/([^/?#]+)/i);
  if (pathMatch?.[1]) {
    try {
      return decodeURIComponent(pathMatch[1]).trim();
    } catch {
      return pathMatch[1].trim();
    }
  }
  return '';
})();

const partnerPortalToken = (() => {
  if (typeof window === 'undefined') return '';
  return (new URLSearchParams(window.location.search).get('partner_portal') ?? '').trim();
})();

if (typeof window !== 'undefined' && import.meta.env.PROD && !trackOrderParam && !partnerPortalToken) {
  const host = window.location.hostname;
  const isNativeShell =
    host === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:' ||
    Boolean((window as unknown as { __RESHOES_NATIVE_APK__?: boolean }).__RESHOES_NATIVE_APK__);
  if (!isNativeShell && 'serviceWorker' in navigator) {
    registerSW({ immediate: true });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {partnerPortalToken ? (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#F4F6F7] text-xs font-semibold text-[#667887]">
            Memuat portal mitra...
          </div>
        }
      >
        <PublicPartnerPortalScreen token={partnerPortalToken} />
      </Suspense>
    ) : trackOrderParam ? (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#F4F6F7] text-xs font-semibold text-[#667887]">
            Memuat status order...
          </div>
        }
      >
        <PublicOrderTrackingScreen initialOrderNumber={trackOrderParam} />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>
);
