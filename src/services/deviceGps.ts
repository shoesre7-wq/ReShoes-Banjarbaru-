export interface AndroidLocationStatusPayload {
  supported: boolean;
  hasPermission: boolean;
  fineGranted: boolean;
  coarseGranted: boolean;
  gpsProviderEnabled: boolean;
  networkProviderEnabled: boolean;
  isLocationEnabled: boolean;
}

interface AndroidLocationBridgeApi {
  isSupported?: () => boolean;
  hasLocationPermission?: () => boolean;
  isGpsEnabled?: () => boolean;
  getLocationStatus?: () => string;
  requestLocationPermissions?: () => void;
  openLocationSettings?: () => void;
}

export interface DeviceGpsStatusResult {
  isNativeAndroid: boolean;
  isSupported: boolean;
  hasPermission: boolean | null;
  permissionState: 'granted' | 'denied' | 'prompt' | 'unknown';
  isGpsEnabled: boolean | null;
  gpsProviderEnabled: boolean | null;
  networkProviderEnabled: boolean | null;
}

export type LiveGpsCaptureStatus =
  | 'IDLE'
  | 'LOCATING'
  | 'READY'
  | 'GPS_DISABLED'
  | 'PERMISSION_DENIED'
  | 'TIMEOUT'
  | 'UNAVAILABLE'
  | 'ERROR';

export interface LiveGpsCaptureResult {
  status: LiveGpsCaptureStatus;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  isMockFlag: boolean;
  errorMessage: string | null;
  capturedAt: number | null;
}

function getAndroidLocationBridge(): AndroidLocationBridgeApi | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { __RESHOES_LOCATION_BRIDGE__?: AndroidLocationBridgeApi };
  return win.__RESHOES_LOCATION_BRIDGE__ ?? null;
}

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { __RESHOES_NATIVE_APK__?: boolean };
  return Boolean(win.__RESHOES_NATIVE_APK__ || getAndroidLocationBridge());
}

export function hasAndroidLocationSettingsShortcut(): boolean {
  const bridge = getAndroidLocationBridge();
  return Boolean(bridge && typeof bridge.openLocationSettings === 'function');
}

export function readAndroidLocationStatus(): AndroidLocationStatusPayload | null {
  const bridge = getAndroidLocationBridge();
  if (!bridge || typeof bridge.getLocationStatus !== 'function') return null;
  try {
    const raw = bridge.getLocationStatus();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AndroidLocationStatusPayload>;
    return {
      supported: Boolean(parsed.supported),
      hasPermission: Boolean(parsed.hasPermission),
      fineGranted: Boolean(parsed.fineGranted),
      coarseGranted: Boolean(parsed.coarseGranted),
      gpsProviderEnabled: Boolean(parsed.gpsProviderEnabled),
      networkProviderEnabled: Boolean(parsed.networkProviderEnabled),
      isLocationEnabled: Boolean(parsed.isLocationEnabled),
    };
  } catch {
    return null;
  }
}

export function requestAndroidLocationPermissions(): boolean {
  const bridge = getAndroidLocationBridge();
  if (!bridge || typeof bridge.requestLocationPermissions !== 'function') return false;
  try {
    bridge.requestLocationPermissions();
    return true;
  } catch {
    return false;
  }
}

export function openAndroidLocationSettings(): boolean {
  const bridge = getAndroidLocationBridge();
  if (!bridge || typeof bridge.openLocationSettings !== 'function') return false;
  try {
    bridge.openLocationSettings();
    return true;
  } catch {
    return false;
  }
}

export async function getDeviceGpsStatus(): Promise<DeviceGpsStatusResult> {
  const native = readAndroidLocationStatus();
  if (native) {
    return {
      isNativeAndroid: true,
      isSupported: native.supported,
      hasPermission: native.hasPermission,
      permissionState: native.hasPermission ? 'granted' : 'prompt',
      isGpsEnabled: native.isLocationEnabled,
      gpsProviderEnabled: native.gpsProviderEnabled,
      networkProviderEnabled: native.networkProviderEnabled,
    };
  }

  const supported = typeof navigator !== 'undefined' && Boolean(navigator.geolocation);
  let permissionState: DeviceGpsStatusResult['permissionState'] = 'unknown';

  if (typeof navigator !== 'undefined' && navigator.permissions && typeof navigator.permissions.query === 'function') {
    try {
      const res = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      if (res.state === 'granted' || res.state === 'denied' || res.state === 'prompt') {
        permissionState = res.state;
      }
    } catch {
      permissionState = 'unknown';
    }
  }

  return {
    isNativeAndroid: isNativeAndroidApp(),
    isSupported: supported,
    hasPermission: permissionState === 'granted' ? true : permissionState === 'denied' ? false : null,
    permissionState,
    isGpsEnabled: null,
    gpsProviderEnabled: null,
    networkProviderEnabled: null,
  };
}

export function captureDeviceGpsPosition(timeoutMs = 12_000): Promise<LiveGpsCaptureResult> {
  return new Promise((resolve) => {
    const win =
      typeof window !== 'undefined'
        ? (window as unknown as {
            __RESHOES_MOCK_GPS__?: {
              latitude: number;
              longitude: number;
              accuracyMeters?: number;
              isMockFlag?: boolean;
            };
          })
        : null;

    if (win?.__RESHOES_MOCK_GPS__) {
      resolve({
        status: 'READY',
        latitude: win.__RESHOES_MOCK_GPS__.latitude,
        longitude: win.__RESHOES_MOCK_GPS__.longitude,
        accuracyMeters: win.__RESHOES_MOCK_GPS__.accuracyMeters ?? 12,
        isMockFlag: Boolean(win.__RESHOES_MOCK_GPS__.isMockFlag),
        errorMessage: null,
        capturedAt: Date.now(),
      });
      return;
    }

    // Check Android native GPS toggle & permission state first for instant feedback
    const native = readAndroidLocationStatus();
    if (native) {
      if (!native.isLocationEnabled) {
        resolve({
          status: 'GPS_DISABLED',
          latitude: null,
          longitude: null,
          accuracyMeters: null,
          isMockFlag: false,
          errorMessage: 'GPS perangkat Anda sedang nonaktif. Tekan "Aktifkan GPS" lalu kembali ke aplikasi.',
          capturedAt: Date.now(),
        });
        return;
      }
      if (!native.hasPermission) {
        requestAndroidLocationPermissions();
      }
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({
        status: 'UNAVAILABLE',
        latitude: null,
        longitude: null,
        accuracyMeters: null,
        isMockFlag: false,
        errorMessage: 'Perangkat/browser tidak mendukung layanan lokasi GPS.',
        capturedAt: Date.now(),
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          status: 'READY',
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          isMockFlag: false,
          errorMessage: null,
          capturedAt: Date.now(),
        });
      },
      (err) => {
        const recheckNative = readAndroidLocationStatus();
        if (recheckNative && !recheckNative.isLocationEnabled) {
          resolve({
            status: 'GPS_DISABLED',
            latitude: null,
            longitude: null,
            accuracyMeters: null,
            isMockFlag: false,
            errorMessage: 'GPS perangkat Anda sedang nonaktif. Aktifkan Lokasi/GPS terlebih dahulu.',
            capturedAt: Date.now(),
          });
          return;
        }

        if (err.code === 1) {
          resolve({
            status: 'PERMISSION_DENIED',
            latitude: null,
            longitude: null,
            accuracyMeters: null,
            isMockFlag: false,
            errorMessage: 'Izin lokasi ditolak. Izinkan akses lokasi agar absensi GPS dapat diproses.',
            capturedAt: Date.now(),
          });
          return;
        }

        if (err.code === 3) {
          resolve({
            status: 'TIMEOUT',
            latitude: null,
            longitude: null,
            accuracyMeters: null,
            isMockFlag: false,
            errorMessage: 'Sinyal GPS terlalu lama ditemukan. Pastikan GPS aktif dan coba lagi di area terbuka.',
            capturedAt: Date.now(),
          });
          return;
        }

        resolve({
          status: 'UNAVAILABLE',
          latitude: null,
          longitude: null,
          accuracyMeters: null,
          isMockFlag: false,
          errorMessage: err.message || 'Gagal membaca lokasi GPS. Pastikan fitur Lokasi/GPS perangkat aktif.',
          capturedAt: Date.now(),
        });
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 10_000 },
    );
  });
}
