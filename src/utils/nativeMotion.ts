export type NativeHapticStyle = 'light' | 'medium' | 'success' | 'warning';

interface AndroidHapticsBridgeApi {
  impact?: (style: string) => void;
}

function getAndroidHapticsBridge(): AndroidHapticsBridgeApi | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { __RESHOES_HAPTICS_BRIDGE__?: AndroidHapticsBridgeApi };
  return win.__RESHOES_HAPTICS_BRIDGE__ ?? null;
}

export function triggerNativeHaptic(style: NativeHapticStyle = 'light'): void {
  try {
    const bridge = getAndroidHapticsBridge();
    if (bridge && typeof bridge.impact === 'function') {
      bridge.impact(style);
      return;
    }
  } catch {
    // Ignore native bridge exceptions
  }
}

type BackHandlerEntry = {
  id: number;
  handler: () => boolean;
};

const backHandlerStack: BackHandlerEntry[] = [];
let nextBackHandlerId = 1;
let globalBackBridgeInstalled = false;
let globalHapticListenerInstalled = false;

export function ensureGlobalNativeBackBridge(): void {
  if (typeof window === 'undefined' || globalBackBridgeInstalled) return;
  globalBackBridgeInstalled = true;
  const win = window as unknown as { __RESHOES_HANDLE_ANDROID_BACK__?: () => boolean };
  win.__RESHOES_HANDLE_ANDROID_BACK__ = () => {
    for (let i = backHandlerStack.length - 1; i >= 0; i--) {
      try {
        if (backHandlerStack[i].handler()) {
          triggerNativeHaptic('light');
          return true;
        }
      } catch {
        // Ignore handler error
      }
    }
    return false;
  };
}

export function registerNativeBackHandler(handler: () => boolean): () => void {
  ensureGlobalNativeBackBridge();
  const id = nextBackHandlerId++;
  backHandlerStack.push({ id, handler });
  return () => {
    const idx = backHandlerStack.findIndex((item) => item.id === id);
    if (idx !== -1) {
      backHandlerStack.splice(idx, 1);
    }
  };
}

export function installApkTactileHaptics(): () => void {
  if (typeof document === 'undefined' || globalHapticListenerInstalled) {
    return () => {};
  }
  globalHapticListenerInstalled = true;
  const handlePointerDown = (ev: PointerEvent) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const interactive = target.closest('button, [role="button"], [data-rn-pressable]');
    if (!interactive) return;
    if (interactive.hasAttribute('disabled') || interactive.getAttribute('aria-disabled') === 'true') return;
    const customStyle = interactive.getAttribute('data-rn-haptic') as NativeHapticStyle | null;
    triggerNativeHaptic(customStyle || 'light');
  };
  document.addEventListener('pointerdown', handlePointerDown, { passive: true });
  return () => {
    document.removeEventListener('pointerdown', handlePointerDown);
    globalHapticListenerInstalled = false;
  };
}
