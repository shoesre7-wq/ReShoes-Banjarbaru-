import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';

if (typeof window !== 'undefined' && import.meta.env.PROD) {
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
    <App />
  </StrictMode>
);
