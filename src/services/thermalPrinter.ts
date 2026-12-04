import { useEffect, useState } from 'react';
import { PrinterReceiptSettings } from '../types/models';

export type ThermalTransportType = 'NONE' | 'BLUETOOTH' | 'SERIAL' | 'USB';

export interface ThermalPrinterConnectionState {
  connected: boolean;
  transport: ThermalTransportType;
  deviceName: string;
  lastError: string | null;
  busy: boolean;
}

export interface ThermalPrintResult {
  ok: boolean;
  mode: 'BLUETOOTH' | 'SERIAL' | 'USB' | 'BROWSER_FALLBACK';
  message: string;
}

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

// Minimal ambient typings for Web Bluetooth / Web Serial / WebUSB so TS builds cleanly everywhere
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
  };
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
  };
  usb?: {
    requestDevice: (options: { filters: Array<Record<string, unknown>> }) => Promise<UsbDeviceLike>;
  };
}

let activeBleDevice: BleDeviceLike | null = null;
let activeBleChar: BleCharacteristicLike | null = null;
let activeSerialPort: SerialPortLike | null = null;
let activeUsbDevice: UsbDeviceLike | null = null;
let activeUsbEndpoint: number | null = null;

let currentState: ThermalPrinterConnectionState = {
  connected: false,
  transport: 'NONE',
  deviceName: '',
  lastError: null,
  busy: false,
};

const listeners = new Set<(state: ThermalPrinterConnectionState) => void>();

function emitState(patch: Partial<ThermalPrinterConnectionState>): void {
  currentState = { ...currentState, ...patch };
  listeners.forEach((fn) => fn(currentState));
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
  bluetooth: boolean;
  serial: boolean;
  usb: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { bluetooth: false, serial: false, usb: false };
  }
  const nav = navigator as ThermalNavigator;
  return {
    bluetooth: Boolean(nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function'),
    serial: Boolean(nav.serial && typeof nav.serial.requestPort === 'function'),
    usb: Boolean(nav.usb && typeof nav.usb.requestDevice === 'function'),
  };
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

      if (isHeader) {
        push(0x1b, 0x45, 0x01); // Bold ON
      } else if (isTotal) {
        push(0x1b, 0x45, 0x01);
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
  // Try known thermal printer service/characteristic pairs first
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

  // Fallback: enumerate all primary services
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

export async function disconnectThermalPrinter(): Promise<void> {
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
  emitState({
    connected: false,
    transport: 'NONE',
    deviceName: '',
    lastError: null,
    busy: false,
  });
}

export async function connectThermalBluetooth(): Promise<{ ok: boolean; deviceName?: string; error?: string }> {
  const nav = navigator as ThermalNavigator;
  if (!nav.bluetooth?.requestDevice) {
    const err = 'Web Bluetooth tidak tersedia di browser ini. Gunakan Chrome/Edge Android atau Desktop via HTTPS.';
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
    if (!device.gatt) {
      throw new Error('Perangkat Bluetooth tidak mendukung GATT.');
    }
    const server = await device.gatt.connect();
    const characteristic = await discoverWritableBleCharacteristic(server);

    device.addEventListener?.('gattserverdisconnected', () => {
      activeBleChar = null;
      if (currentState.transport === 'BLUETOOTH') {
        emitState({
          connected: false,
          transport: 'NONE',
          deviceName: '',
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
      lastError: null,
      busy: false,
    });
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
      filters: [{ classCode: 7 }], // USB Printer class
    });
    await device.open();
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
      lastError: null,
      busy: false,
    });
    return { ok: true, deviceName: label };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungkan printer WebUSB.';
    emitState({ busy: false, lastError: msg });
    return { ok: false, error: msg };
  }
}

async function sendBytesOverActiveTransport(payload: Uint8Array): Promise<ThermalTransportType> {
  if (activeBleChar && activeBleDevice?.gatt) {
    if (!activeBleDevice.gatt.connected) {
      const server = await activeBleDevice.gatt.connect();
      activeBleChar = await discoverWritableBleCharacteristic(server);
    }
    // BLE MTU-safe chunking (96 bytes per write with tiny pause prevents buffer overflow on 58mm printers)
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
 * 1. If a thermal printer (Bluetooth / Serial / USB) is already connected, prints ESC/POS immediately.
 * 2. If not connected and hardware thermal API is available, prompts direct pairing & prints immediately.
 * 3. If hardware API is unsupported (e.g. desktop Firefox/Safari or sandboxed iframe) or user cancels pairing,
 *    gracefully falls back to thermal-sized print dialog (when allowBrowserFallback = true).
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
      let connectRes: { ok: boolean; deviceName?: string; error?: string } = { ok: false };

      if (options?.preferredTransport === 'SERIAL' && caps.serial) {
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
              caps.bluetooth || caps.serial || caps.usb
                ? 'Pairing printer thermal dibatalkan/tidak tersedia — membuka dialog cetak thermal 58/80mm.'
                : 'Browser ini tidak mendukung koneksi Bluetooth/Serial langsung — membuka dialog cetak thermal 58/80mm.',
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
