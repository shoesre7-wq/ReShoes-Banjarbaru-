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

const trackOrderParam =
  typeof window !== 'undefined'
    ? (new URLSearchParams(window.location.search).get('track') ?? '').trim()
    : '';

if (typeof window !== 'undefined' && import.meta.env.PROD && !trackOrderParam) {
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
    {trackOrderParam ? (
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
