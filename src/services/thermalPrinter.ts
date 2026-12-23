import { useEffect, useState } from 'react';
import { PrinterReceiptSettings } from '../types/models';

export type ThermalTransportType = 'NONE' | 'ANDROID_SPP' | 'ANDROID_BLE' | 'BLUETOOTH' | 'SERIAL' | 'USB';

export interface ThermalPrinterConnectionState {
  connected: boolean;
  transport: ThermalTransportType;
  deviceName: string;
  deviceAddress?: string;
  lastError: string | null;
  busy: boolean;
}

export interface ThermalPrintResult {
  ok: boolean;
  mode: 'ANDROID_SPP' | 'ANDROID_BLE' | 'BLUETOOTH' | 'SERIAL' | 'USB' | 'BROWSER_FALLBACK';
  message: string;
}

export interface AndroidPairedPrinterInfo {
  name: string;
  address: string;
  isPrinterLikely: boolean;
  deviceType?: string;
}

export interface AndroidBluetoothBridgeStatus {
  supported: boolean;
  bluetoothEnabled: boolean;
  hasPermission: boolean;
  connected: boolean;
  transport: string;
  deviceName: string;
  deviceAddress: string;
  lastError: string;
}

interface AndroidThermalBridge {
  isSupported: () => boolean;
  isBluetoothEnabled?: () => boolean;
  hasBluetoothPermission: () => boolean;
  requestPermissions: () => void;
  requestEnableBluetooth?: () => void;
  openBluetoothSettings?: () => void;
  getStatus: () => string;
  listPairedPrinters: () => string;
  connectPrinter: (address: string) => string;
  disconnectPrinter: () => string;
  printEscPosBase64: (addressOrEmpty: string, base64Payload: string) => string;
}

declare global {
  interface Window {
    __RESHOES_THERMAL_BRIDGE__?: AndroidThermalBridge;
  }
}

const LAST_ANDROID_PRINTER_KEY = 'reshoes_last_android_printer_addr';

// Common BLE GATT Service UUIDs used by 58mm/80mm ESC/POS thermal printers
// (RPP02N, MPT-II, Eppos, Panda, VSC, Xprinter, ZJiang, Star, Epson BLE)
const THERMAL_BLE_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000fff0-0000-1000-8000-00805f9b34fb',
];

const THERMAL_BLE_WRITE_CHAR_UUIDS = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  '0000ae01-0000-1000-8000-00805f9b34fb',
  '0000fff2-0000-1000-8000-00805f9b34fb',
];

interface BleCharacteristicLike {
  uuid: string;
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  writeValue?: (data: BufferSource) => Promise<void>;
}

interface BleServiceLike {
  getCharacteristic: (uuid: string) => Promise<BleCharacteristicLike>;
  getCharacteristics: () => Promise<BleCharacteristicLike[]>;
}

interface BleServerLike {
  connected: boolean;
  connect: () => Promise<BleServerLike>;
  disconnect: () => void;
  getPrimaryService: (uuid: string) => Promise<BleServiceLike>;
  getPrimaryServices: () => Promise<BleServiceLike[]>;
}

interface BleDeviceLike {
  name?: string;
  gatt?: BleServerLike;
  addEventListener?: (event: string, cb: () => void) => void;
}

interface SerialPortLike {
  readable?: unknown;
  writable?: WritableStream<Uint8Array> | null;
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
}

interface UsbDeviceLike {
  productName?: string;
  manufacturerName?: string;
  opened: boolean;
  configuration: {
    interfaces: Array<{
      interfaceNumber: number;
      alternate: {
        endpoints: Array<{
          direction: string;
          endpointNumber: number;
          type: string;
        }>;
      };
    }>;
  } | null;
  open: () => Promise<void>;
  selectConfiguration: (n: number) => Promise<void>;
  claimInterface: (n: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<unknown>;
  close: () => Promise<void>;
}

interface ThermalNavigator extends Navigator {
  bluetooth?: {
    requestDevice: (options: Record<string, unknown>) => Promise<BleDeviceLike>;
    getDevices?: () => Promise<BleDeviceLike[]>;
  };
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
    getPorts?: () => Promise<SerialPortLike[]>;
  };
  usb?: {
    requestDevice: (options: { filters: Array<Record<string, unknown>> }) => Promise<UsbDeviceLike>;
    getDevices?: () => Promise<UsbDeviceLike[]>;
  };
}

let activeBleDevice: BleDeviceLike | null = null;
let activeBleChar: BleCharacteristicLike | null = null;
let activeSerialPort: SerialPortLike | null = null;
let activeUsbDevice: UsbDeviceLike | null = null;
let activeUsbEndpoint: number | null = null;
let activeAndroidPrinterAddress = '';

let currentState: ThermalPrinterConnectionState = {
  connected: false,
  transport: 'NONE',
  deviceName: '',
  deviceAddress: '',
  lastError: null,
  busy: false,
};

const listeners = new Set<(state: ThermalPrinterConnectionState) => void>();

function emitState(patch: Partial<ThermalPrinterConnectionState>): void {
  currentState = { ...currentState, ...patch };
  listeners.forEach((fn) => fn(currentState));
}

function getAndroidBridge(): AndroidThermalBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.__RESHOES_THERMAL_BRIDGE__;
  if (!bridge) return null;
  try {
    return bridge.isSupported() ? bridge : null;
  } catch {
    return null;
  }
}

function readSavedAndroidAddress(): string {
  try {
    return localStorage.getItem(LAST_ANDROID_PRINTER_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

function saveAndroidAddress(addr: string): void {
  try {
    if (addr) {
      localStorage.setItem(LAST_ANDROID_PRINTER_KEY, addr);
    }
  } catch {
    // Ignore storage errors
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function getThermalPrinterState(): ThermalPrinterConnectionState {
  return currentState;
}

export function subscribeThermalPrinter(
  listener: (state: ThermalPrinterConnectionState) => void
): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

export function useThermalPrinterStatus(): ThermalPrinterConnectionState {
  const [state, setState] = useState<ThermalPrinterConnectionState>(() => getThermalPrinterState());
  useEffect(() => subscribeThermalPrinter(setState), []);
  return state;
}

export function getThermalCapabilities(): {
  androidBluetooth: boolean;
  bluetooth: boolean;
  serial: boolean;
  usb: boolean;
} {
  const androidBridge = getAndroidBridge();
  if (typeof navigator === 'undefined') {
    return { androidBluetooth: Boolean(androidBridge), bluetooth: false, serial: false, usb: false };
  }
  const nav = navigator as ThermalNavigator;
  const hasWebBle = Boolean(nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function');
  return {
    androidBluetooth: Boolean(androidBridge),
    bluetooth: Boolean(androidBridge) || hasWebBle,
    serial: Boolean(nav.serial && typeof nav.serial.requestPort === 'function'),
    usb: Boolean(nav.usb && typeof nav.usb.requestDevice === 'function'),
  };
}

export function getAndroidBluetoothBridgeStatus(): AndroidBluetoothBridgeStatus {
  const bridge = getAndroidBridge();
  if (!bridge) {
    return {
      supported: false,
      bluetoothEnabled: false,
      hasPermission: false,
      connected: false,
      transport: 'NONE',
      deviceName: '',
      deviceAddress: '',
      lastError: '',
    };
  }
  try {
    const raw = JSON.parse(bridge.getStatus()) as Partial<AndroidBluetoothBridgeStatus>;
    const btEnabled =
      typeof raw.bluetoothEnabled === 'boolean'
        ? raw.bluetoothEnabled
        : typeof bridge.isBluetoothEnabled === 'function'
          ? Boolean(bridge.isBluetoothEnabled())
          : true;
    return {
      supported: true,
      bluetoothEnabled: btEnabled,
      hasPermission: Boolean(raw.hasPermission ?? bridge.hasBluetoothPermission()),
      connected: Boolean(raw.connected),
      transport: raw.transport || (raw.connected ? 'ANDROID_SPP' : 'NONE'),
      deviceName: raw.deviceName || '',
      deviceAddress: raw.deviceAddress || '',
      lastError: raw.lastError || '',
    };
  } catch {
    return {
      supported: true,
      bluetoothEnabled: typeof bridge.isBluetoothEnabled === 'function' ? Boolean(bridge.isBluetoothEnabled()) : true,
      hasPermission: Boolean(bridge.hasBluetoothPermission()),
      connected: false,
      transport: 'NONE',
      deviceName: '',
      deviceAddress: '',
      lastError: '',
    };
  }
}

export function requestAndroidBluetoothPermissions(): boolean {
  const bridge = getAndroidBridge();
  if (!bridge) return false;
  try {
    bridge.requestPermissions();
    return true;
  } catch {
    return false;
  }
}

export function requestEnableAndroidBluetooth(): boolean {
  const bridge = getAndroidBridge();
  if (!bridge) return false;
  try {
    if (typeof bridge.requestEnableBluetooth === 'function') {
      bridge.requestEnableBluetooth();
      return true;
    }
    if (typeof bridge.openBluetoothSettings === 'function') {
      bridge.openBluetoothSettings();
      return true;
    }
  } catch {
    // Ignore errors
  }
  return false;
}

export function openAndroidBluetoothSettings(): boolean {
  const bridge = getAndroidBridge();
  if (!bridge) return false;
  try {
    if (typeof bridge.openBluetoothSettings === 'function') {
      bridge.openBluetoothSettings();
      return true;
    }
  } catch {
    // Ignore errors
  }
  return false;
}

export function syncAndroidThermalStatus(): AndroidBluetoothBridgeStatus {
  const status = getAndroidBluetoothBridgeStatus();
  if (status.supported) {
    if (status.connected) {
      const transport: ThermalTransportType =
        status.transport === 'ANDROID_BLE' ? 'ANDROID_BLE' : 'ANDROID_SPP';
      if (status.deviceAddress) {
        activeAndroidPrinterAddress = status.deviceAddress;
      }
      emitState({
        connected: true,
        transport,
        deviceName: status.deviceName || 'Printer Bluetooth',
        deviceAddress: status.deviceAddress,
        lastError: null,
        busy: false,
      });
    } else if (currentState.transport === 'ANDROID_SPP' || currentState.transport === 'ANDROID_BLE') {
      emitState({
        connected: false,
        transport: 'NONE',
        deviceName: '',
        deviceAddress: '',
      });
    }
  }
  return status;
}

export function subscribeAndroidBluetoothEvents(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = () => listener();
  window.addEventListener('reshoes:android-bluetooth-permission', handler);
  window.addEventListener('reshoes:android-bluetooth-enabled', handler);
  window.addEventListener('reshoes:app-resume', handler);
  return () => {
    window.removeEventListener('reshoes:android-bluetooth-permission', handler);
    window.removeEventListener('reshoes:android-bluetooth-enabled', handler);
    window.removeEventListener('reshoes:app-resume', handler);
  };
}

export function listAndroidPairedPrinters(): {
  ok: boolean;
  printers: AndroidPairedPrinterInfo[];
  error?: string;
  needsPermission?: boolean;
  needsBluetoothEnable?: boolean;
  bluetoothEnabled?: boolean;
  hasPermission?: boolean;
} {
  const bridge = getAndroidBridge();
  if (!bridge) {
    return { ok: false, printers: [], error: 'Bridge Bluetooth Android hanya aktif di APK Android.' };
  }
  try {
    const parsed = JSON.parse(bridge.listPairedPrinters()) as {
      ok?: boolean;
      printers?: AndroidPairedPrinterInfo[];
      error?: string;
      needsPermission?: boolean;
      needsBluetoothEnable?: boolean;
      bluetoothEnabled?: boolean;
      hasPermission?: boolean;
    };
    return {
      ok: Boolean(parsed.ok),
      printers: Array.isArray(parsed.printers) ? parsed.printers : [],
      error: parsed.error,
      needsPermission: Boolean(parsed.needsPermission),
      needsBluetoothEnable: Boolean(parsed.needsBluetoothEnable),
      bluetoothEnabled: parsed.bluetoothEnabled,
      hasPermission: parsed.hasPermission,
    };
  } catch {
    return { ok: false, printers: [], error: 'Gagal membaca daftar printer Bluetooth Android.' };
  }
}

export async function connectAndroidThermalPrinter(
  targetAddress?: string
): Promise<{
  ok: boolean;
  deviceName?: string;
  deviceAddress?: string;
  transport?: 'ANDROID_SPP' | 'ANDROID_BLE';
  needsPermission?: boolean;
  needsBluetoothEnable?: boolean;
  error?: string;
}> {
  const bridge = getAndroidBridge();
  if (!bridge) {
    return { ok: false, error: 'Bridge Bluetooth Android tidak tersedia di browser web.' };
  }

  emitState({ busy: true, lastError: null });
  try {
    const addr = (targetAddress ?? '').trim() || readSavedAndroidAddress();
    const res = JSON.parse(bridge.connectPrinter(addr)) as {
      ok?: boolean;
      deviceName?: string;
      deviceAddress?: string;
      transport?: string;
      needsPermission?: boolean;
      needsBluetoothEnable?: boolean;
      error?: string;
    };
    if (!res.ok) {
      if (res.needsBluetoothEnable) {
        requestEnableAndroidBluetooth();
      }
      const err = res.error || 'Gagal terhubung ke printer Bluetooth Android.';
      emitState({ busy: false, lastError: err });
      return {
        ok: false,
        needsPermission: Boolean(res.needsPermission),
        needsBluetoothEnable: Boolean(res.needsBluetoothEnable),
        error: err,
      };
    }
    const deviceName = res.deviceName || 'Printer Bluetooth';
    const deviceAddress = res.deviceAddress || addr;
    const transport: 'ANDROID_SPP' | 'ANDROID_BLE' =
      res.transport === 'ANDROID_BLE' ? 'ANDROID_BLE' : 'ANDROID_SPP';
    activeAndroidPrinterAddress = deviceAddress;
    saveAndroidAddress(deviceAddress);
    emitState({
      connected: true,
      transport,
      deviceName,
      deviceAddress,
      lastError: null,
      busy: false,
    });
    return { ok: true, deviceName, deviceAddress, transport };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal terhubung ke printer Bluetooth Android.';
    emitState({ busy: false, lastError: msg });
    return { ok: false, error: msg };
  }
}

function sanitizeAsciiLine(raw: string): string {
  return raw
    .replace(/[•·]/g, '-')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/Rp\s*/g, 'Rp')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function wrapLine(line: string, maxCols: number): string[] {
  const cleaned = sanitizeAsciiLine(line);
  if (cleaned.length <= maxCols) return [cleaned];
  const out: string[] = [];
  let cursor = cleaned;
  while (cursor.length > maxCols) {
    let breakAt = cursor.lastIndexOf(' ', maxCols);
    if (breakAt <= 4) breakAt = maxCols;
    out.push(cursor.slice(0, breakAt).trimEnd());
    cursor = cursor.slice(breakAt).trimStart();
  }
  if (cursor.length > 0) out.push(cursor);
  return out;
}

/**
 * Encodes plain receipt text into standard ESC/POS command bytes
 * compatible with 58mm (32 col) and 80mm (46/48 col) thermal printers.
 */
export function encodeEscPosReceipt(
  plainText: string,
  settings?: Partial<PrinterReceiptSettings>
): Uint8Array {
  const paperWidthMm = settings?.paperWidthMm ?? 58;
  const maxCols = paperWidthMm >= 80 ? 46 : 32;
  const copies = Math.max(1, Math.min(3, settings?.copies ?? 1));
  const fontSize = settings?.fontSize ?? 'NORMAL';

  const bytes: number[] = [];
  const push = (...nums: number[]) => {
    for (const n of nums) bytes.push(n & 0xff);
  };
  const pushText = (txt: string) => {
    for (let i = 0; i < txt.length; i++) {
      const code = txt.charCodeAt(i);
      bytes.push(code >= 32 && code <= 126 ? code : 32);
    }
  };

  const rawLines = plainText.replace(/\r\n/g, '\n').split('\n');

  for (let copy = 0; copy < copies; copy++) {
    // ESC @ : Initialize printer
    push(0x1b, 0x40);
    // ESC a 0 : Left align
    push(0x1b, 0x61, 0x00);
    // Font selection (ESC M 0/1) & character size (GS ! n)
    if (fontSize === 'SMALL') {
      push(0x1b, 0x4d, 0x01); // Font B (compact)
      push(0x1d, 0x21, 0x00);
    } else if (fontSize === 'LARGE') {
      push(0x1b, 0x4d, 0x00);
      push(0x1d, 0x21, 0x01); // Double height
    } else {
      push(0x1b, 0x4d, 0x00); // Font A
      push(0x1d, 0x21, 0x00);
    }

    rawLines.forEach((rawLine, lineIdx) => {
      const trimmed = rawLine.trim();
      const isHeader = lineIdx === 0 && trimmed.length > 0;
      const isTotal = /^TOTAL\s*:/i.test(trimmed) || /^TOTAL DITERIMA/i.test(trimmed);

      if (isHeader || isTotal) {
        push(0x1b, 0x45, 0x01); // Bold ON
      }

      const wrapped = wrapLine(rawLine, maxCols);
      wrapped.forEach((w) => {
        pushText(w);
        push(0x0a); // LF
      });

      if (isHeader || isTotal) {
        push(0x1b, 0x45, 0x00); // Bold OFF
      }
    });

    // Feed 4 lines & partial cut (GS V 66 0)
    push(0x0a, 0x0a, 0x0a, 0x0a);
    push(0x1d, 0x56, 0x42, 0x00);
  }

  return new Uint8Array(bytes);
}

async function discoverWritableBleCharacteristic(server: BleServerLike): Promise<BleCharacteristicLike> {
  for (const svcUuid of THERMAL_BLE_SERVICE_UUIDS) {
    try {
      const service = await server.getPrimaryService(svcUuid);
      for (const charUuid of THERMAL_BLE_WRITE_CHAR_UUIDS) {
        try {
          const ch = await service.getCharacteristic(charUuid);
          if (ch.properties.writeWithoutResponse || ch.properties.write) {
            return ch;
          }
        } catch {
          // Try next characteristic
        }
      }
      const chars = await service.getCharacteristics();
      const writable = chars.find((c) => c.properties.writeWithoutResponse || c.properties.write);
      if (writable) return writable;
    } catch {
      // Service not present on this printer
    }
  }

  const services = await server.getPrimaryServices();
  for (const svc of services) {
    try {
      const chars = await svc.getCharacteristics();
      const writable = chars.find((c) => c.properties.writeWithoutResponse || c.properties.write);
      if (writable) return writable;
    } catch {
      // Skip unreadable service
    }
  }

  throw new Error('Characteristic tulis ESC/POS tidak ditemukan pada printer Bluetooth ini.');
}

async function attachUsbDevice(device: UsbDeviceLike): Promise<string> {
  if (!device.opened) {
    await device.open();
  }
  if (!device.configuration) {
    await device.selectConfiguration(1);
  }
  const iface = device.configuration?.interfaces.find((i) =>
    i.alternate.endpoints.some((e) => e.direction === 'out')
  );
  if (!iface) {
    throw new Error('Endpoint OUT printer USB tidak ditemukan.');
  }
  await device.claimInterface(iface.interfaceNumber);
  const outEndpoint = iface.alternate.endpoints.find((e) => e.direction === 'out')!;
  activeUsbDevice = device;
  activeUsbEndpoint = outEndpoint.endpointNumber;
  const label = [device.manufacturerName, device.productName].filter(Boolean).join(' ') || 'Thermal USB Printer';
  emitState({
    connected: true,
    transport: 'USB',
    deviceName: label,
    deviceAddress: '',
    lastError: null,
    busy: false,
  });
  return label;
}

async function attachBleDevice(device: BleDeviceLike): Promise<string> {
  if (!device.gatt) {
    throw new Error('Perangkat Bluetooth tidak mendukung GATT.');
  }
  const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
  const characteristic = await discoverWritableBleCharacteristic(server);

  device.addEventListener?.('gattserverdisconnected', () => {
    activeBleChar = null;
    if (currentState.transport === 'BLUETOOTH') {
      emitState({
        connected: false,
        transport: 'NONE',
        deviceName: '',
        deviceAddress: '',
      });
    }
  });

  activeBleDevice = device;
  activeBleChar = characteristic;
  const label = device.name?.trim() || 'Thermal Printer Bluetooth';
  emitState({
    connected: true,
    transport: 'BLUETOOTH',
    deviceName: label,
    deviceAddress: '',
    lastError: null,
    busy: false,
  });
  return label;
}

export async function disconnectThermalPrinter(): Promise<void> {
  const bridge = getAndroidBridge();
  if (bridge) {
    try {
      bridge.disconnectPrinter();
    } catch {
      // Ignore bridge disconnect errors
    }
  }
  try {
    if (activeBleDevice?.gatt?.connected) {
      activeBleDevice.gatt.disconnect();
    }
  } catch {
    // Ignore disconnect errors
  }
  try {
    if (activeSerialPort) {
      await activeSerialPort.close();
    }
  } catch {
    // Ignore close errors
  }
  try {
    if (activeUsbDevice?.opened) {
      await activeUsbDevice.close();
    }
  } catch {
    // Ignore close errors
  }
  activeBleDevice = null;
  activeBleChar = null;
  activeSerialPort = null;
  activeUsbDevice = null;
  activeUsbEndpoint = null;
  activeAndroidPrinterAddress = '';
  emitState({
    connected: false,
    transport: 'NONE',
    deviceName: '',
    deviceAddress: '',
    lastError: null,
    busy: false,
  });
}

export async function tryAutoReconnectThermal(): Promise<{ ok: boolean; deviceName?: string }> {
  if (currentState.connected) {
    return { ok: true, deviceName: currentState.deviceName };
  }

  // 1. Native Android Bluetooth SPP auto-reconnect
  const bridge = getAndroidBridge();
  if (bridge) {
    const saved = readSavedAndroidAddress();
    const res = await connectAndroidThermalPrinter(saved);
    if (res.ok) return { ok: true, deviceName: res.deviceName };
  }

  if (typeof navigator === 'undefined') return { ok: false };
  const nav = navigator as ThermalNavigator;

  // 2. Previously granted Web Serial port
  if (nav.serial?.getPorts) {
    try {
      const ports = await nav.serial.getPorts();
      if (ports.length > 0) {
        const port = ports[0];
        if (!port.writable) {
          await port.open({ baudRate: 9600 });
        }
        activeSerialPort = port;
        const label = 'Thermal USB/Serial (Auto)';
        emitState({
          connected: true,
          transport: 'SERIAL',
          deviceName: label,
          deviceAddress: '',
          lastError: null,
          busy: false,
        });
        return { ok: true, deviceName: label };
      }
    } catch {
      // Continue to next transport
    }
  }

  // 3. Previously granted WebUSB printer
  if (nav.usb?.getDevices) {
    try {
      const devices = await nav.usb.getDevices();
      if (devices.length > 0) {
        const label = await attachUsbDevice(devices[0]);
        return { ok: true, deviceName: label };
      }
    } catch {
      // Continue to next transport
    }
  }

  // 4. Previously granted Web Bluetooth printer
  if (nav.bluetooth?.getDevices) {
    try {
      const devices = await nav.bluetooth.getDevices();
      if (devices.length > 0) {
        const label = await attachBleDevice(devices[0]);
        return { ok: true, deviceName: label };
      }
    } catch {
      // Ignore silent BLE reconnect errors
    }
  }

  return { ok: false };
}

export async function connectThermalBluetooth(): Promise<{ ok: boolean; deviceName?: string; error?: string }> {
  const androidBridge = getAndroidBridge();
  if (androidBridge) {
    return connectAndroidThermalPrinter();
  }

  const nav = navigator as ThermalNavigator;
  if (!nav.bluetooth?.requestDevice) {
    const err = 'Web Bluetooth tidak tersedia di browser ini. Gunakan Chrome/Edge Android, Desktop via HTTPS, atau APK ReShoes.';
    emitState({ lastError: err });
    return { ok: false, error: err };
  }

  emitState({ busy: true, lastError: null });
  try {
    await disconnectThermalPrinter();
    const device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: THERMAL_BLE_SERVICE_UUIDS,
    });
    const label = await attachBleDevice(device);
    return { ok: true, deviceName: label };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungkan printer Bluetooth.';
    emitState({ busy: false, lastError: msg });
    return { ok: false, error: msg };
  }
}

export async function connectThermalSerial(baudRate = 9600): Promise<{ ok: boolean; deviceName?: string; error?: string }> {
  const nav = navigator as ThermalNavigator;
  if (!nav.serial?.requestPort) {
    const err = 'Web Serial tidak tersedia di browser ini. Gunakan Chrome/Edge Desktop untuk USB/COM thermal printer.';
    emitState({ lastError: err });
    return { ok: false, error: err };
  }

  emitState({ busy: true, lastError: null });
  try {
    await disconnectThermalPrinter();
    const port = await nav.serial.requestPort();
    await port.open({ baudRate });
    activeSerialPort = port;
    const label = `Thermal USB/Serial (${baudRate} bps)`;
    emitState({
      connected: true,
      transport: 'SERIAL',
      deviceName: label,
      deviceAddress: '',
      lastError: null,
      busy: false,
    });
    return { ok: true, deviceName: label };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungkan printer USB/Serial.';
    emitState({ busy: false, lastError: msg });
    return { ok: false, error: msg };
  }
}

export async function connectThermalUsb(): Promise<{ ok: boolean; deviceName?: string; error?: string }> {
  const nav = navigator as ThermalNavigator;
  if (!nav.usb?.requestDevice) {
    const err = 'WebUSB tidak tersedia di browser ini.';
    emitState({ lastError: err });
    return { ok: false, error: err };
  }

  emitState({ busy: true, lastError: null });
  try {
    await disconnectThermalPrinter();
    const device = await nav.usb.requestDevice({
      filters: [{ classCode: 7 }],
    });
    const label = await attachUsbDevice(device);
    return { ok: true, deviceName: label };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungkan printer WebUSB.';
    emitState({ busy: false, lastError: msg });
    return { ok: false, error: msg };
  }
}

async function sendBytesOverActiveTransport(payload: Uint8Array): Promise<ThermalTransportType> {
  const androidBridge = getAndroidBridge();
  if ((currentState.transport === 'ANDROID_SPP' || currentState.transport === 'ANDROID_BLE') && androidBridge) {
    const b64 = uint8ToBase64(payload);
    const res = JSON.parse(
      androidBridge.printEscPosBase64(activeAndroidPrinterAddress || readSavedAndroidAddress(), b64)
    ) as { ok?: boolean; transport?: string; deviceName?: string; deviceAddress?: string; error?: string };
    if (!res.ok) {
      emitState({ connected: false, transport: 'NONE', deviceName: '', deviceAddress: '' });
      throw new Error(res.error || 'Gagal mencetak via Bluetooth Android.');
    }
    if (res.deviceAddress) {
      activeAndroidPrinterAddress = res.deviceAddress;
      saveAndroidAddress(res.deviceAddress);
    }
    return res.transport === 'ANDROID_BLE' ? 'ANDROID_BLE' : 'ANDROID_SPP';
  }

  if (activeBleChar && activeBleDevice?.gatt) {
    if (!activeBleDevice.gatt.connected) {
      const server = await activeBleDevice.gatt.connect();
      activeBleChar = await discoverWritableBleCharacteristic(server);
    }
    const CHUNK_SIZE = 96;
    for (let offset = 0; offset < payload.length; offset += CHUNK_SIZE) {
      const chunk = payload.slice(offset, offset + CHUNK_SIZE);
      if (activeBleChar.properties.writeWithoutResponse && activeBleChar.writeValueWithoutResponse) {
        await activeBleChar.writeValueWithoutResponse(chunk);
      } else if (activeBleChar.writeValue) {
        await activeBleChar.writeValue(chunk);
      } else {
        throw new Error('Printer Bluetooth tidak menyediakan metode penulisan data.');
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    return 'BLUETOOTH';
  }

  if (activeSerialPort?.writable) {
    const writer = activeSerialPort.writable.getWriter();
    try {
      await writer.write(payload);
    } finally {
      writer.releaseLock();
    }
    return 'SERIAL';
  }

  if (activeUsbDevice?.opened && activeUsbEndpoint !== null) {
    await activeUsbDevice.transferOut(activeUsbEndpoint, payload);
    return 'USB';
  }

  throw new Error('Tidak ada koneksi printer thermal yang aktif.');
}

/**
 * Fallback clean thermal-width print via hidden iframe (no window.open popup, iframe-safe).
 */
export function printThermalViaBrowserDialog(
  plainText: string,
  settings?: Partial<PrinterReceiptSettings>,
  title = 'Struk Thermal ReShoes'
): void {
  const widthMm = settings?.paperWidthMm ?? 58;
  const fontPx = settings?.fontSize === 'SMALL' ? 10 : settings?.fontSize === 'LARGE' ? 13 : 11;
  const marginMm = settings?.marginMm ?? 2;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    document.body.removeChild(iframe);
    window.print();
    return;
  }

  doc.open();
  doc.write('<!doctype html><html><head><meta charset="utf-8"><title></title><style>');
  doc.write(`@page { size: ${widthMm}mm auto; margin: ${marginMm}mm; }`);
  doc.write(
    `body { margin: 0; padding: ${marginMm}mm; width: ${Math.max(46, widthMm - marginMm * 2)}mm; font-family: "Courier New", Courier, monospace; font-size: ${fontPx}px; line-height: 1.35; color: #000; background: #fff; }`
  );
  doc.write('pre { margin: 0; white-space: pre-wrap; word-break: break-word; font-family: inherit; }');
  doc.write('</style></head><body><pre id="receipt"></pre></body></html>');
  doc.close();

  doc.title = title;
  const pre = doc.getElementById('receipt');
  if (pre) {
    pre.textContent = plainText;
  }

  setTimeout(() => {
    try {
      win.focus();
      win.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1000);
    }
  }, 80);
}

/**
 * Primary direct thermal print entry point:
 * 1. If a thermal printer is connected, prints ESC/POS immediately.
 * 2. Tries silent reconnect to previously granted/saved printer (Android Bluetooth SPP, Serial, USB, BLE).
 * 3. Prompts direct thermal pairing if needed & prints immediately.
 * 4. Falls back to thermal-sized print dialog when hardware API is unsupported or cancelled.
 */
export async function printDirectToThermal(
  plainText: string,
  settings?: Partial<PrinterReceiptSettings>,
  options?: { allowBrowserFallback?: boolean; title?: string; preferredTransport?: 'BLUETOOTH' | 'SERIAL' | 'USB' }
): Promise<ThermalPrintResult> {
  const allowFallback = options?.allowBrowserFallback !== false;
  const caps = getThermalCapabilities();

  emitState({ busy: true, lastError: null });
  try {
    if (!currentState.connected) {
      await tryAutoReconnectThermal();
    }

    if (!currentState.connected) {
      let connectRes: { ok: boolean; deviceName?: string; error?: string } = { ok: false };

      if (caps.androidBluetooth) {
        connectRes = await connectAndroidThermalPrinter();
      } else if (options?.preferredTransport === 'SERIAL' && caps.serial) {
        connectRes = await connectThermalSerial();
      } else if (options?.preferredTransport === 'USB' && caps.usb) {
        connectRes = await connectThermalUsb();
      } else if (caps.bluetooth) {
        connectRes = await connectThermalBluetooth();
      } else if (caps.serial) {
        connectRes = await connectThermalSerial();
      } else if (caps.usb) {
        connectRes = await connectThermalUsb();
      }

      if (!connectRes.ok) {
        emitState({ busy: false });
        if (allowFallback) {
          printThermalViaBrowserDialog(plainText, settings, options?.title);
          return {
            ok: true,
            mode: 'BROWSER_FALLBACK',
            message:
              connectRes.error
                ? `${connectRes.error} — membuka dialog cetak thermal 58/80mm.`
                : 'Membuka dialog cetak thermal 58/80mm.',
          };
        }
        return {
          ok: false,
          mode: 'BROWSER_FALLBACK',
          message: connectRes.error || 'Printer thermal belum terhubung.',
        };
      }
    }

    const escPosBytes = encodeEscPosReceipt(plainText, settings);
    const transport = await sendBytesOverActiveTransport(escPosBytes);
    emitState({ busy: false, lastError: null });
    return {
      ok: true,
      mode: transport === 'NONE' ? 'BROWSER_FALLBACK' : transport,
      message: `Struk terkirim langsung ke printer thermal (${currentState.deviceName || transport}).`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal mengirim data ke printer thermal.';
    emitState({ busy: false, lastError: msg });
    if (allowFallback) {
      printThermalViaBrowserDialog(plainText, settings, options?.title);
      return {
        ok: true,
        mode: 'BROWSER_FALLBACK',
        message: `${msg} Dialihkan ke dialog cetak thermal browser.`,
      };
    }
    return { ok: false, mode: 'BROWSER_FALLBACK', message: msg };
  }
}
