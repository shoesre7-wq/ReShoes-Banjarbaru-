import fs from 'node:fs';
import path from 'node:path';

export interface LoadedBrowserLauncher {
  available: boolean;
  reason?: string;
  executablePath?: string;
  launch: () => Promise<{
    newContext: (opts?: Record<string, unknown>) => Promise<{
      newPage: () => Promise<{
        goto: (url: string, opts?: Record<string, unknown>) => Promise<unknown>;
        setViewportSize: (size: { width: number; height: number }) => Promise<void>;
        evaluate: <T>(fn: (() => T) | string) => Promise<T>;
        waitForTimeout: (ms: number) => Promise<void>;
        screenshot: (opts?: Record<string, unknown>) => Promise<Buffer>;
        keyboard: { press: (key: string) => Promise<void> };
        on: (event: string, cb: (...args: unknown[]) => void) => void;
      }>;
      close: () => Promise<void>;
    }>;
    close: () => Promise<void>;
  }>;
}

const KNOWN_CHROMIUM_PATHS = [
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
];

type PlaywrightLikeModule = {
  chromium?: {
    launch: (opts?: Record<string, unknown>) => Promise<unknown>;
    executablePath?: () => string;
  };
};

export async function loadPlaywrightBrowser(): Promise<LoadedBrowserLauncher> {
  const candidates = [
    'playwright',
    '/usr/local/share/bun-global/node_modules/playwright/index.mjs',
    'playwright-core',
    '/usr/local/share/bun-global/node_modules/playwright-core/index.mjs',
  ];

  let pw: PlaywrightLikeModule | null = null;
  for (const modPath of candidates) {
    try {
      if (modPath.startsWith('/') && !fs.existsSync(modPath)) continue;
      pw = (await import(modPath)) as PlaywrightLikeModule;
      if (pw?.chromium?.launch) break;
    } catch {
      pw = null;
    }
  }

  if (!pw?.chromium?.launch) {
    return {
      available: false,
      reason: 'Playwright package not installed in local or global runtime.',
      launch: async () => {
        throw new Error('Playwright unavailable');
      },
    };
  }

  let execPath = KNOWN_CHROMIUM_PATHS.find((p) => fs.existsSync(p));
  if (!execPath && typeof pw.chromium.executablePath === 'function') {
    try {
      const p = pw.chromium.executablePath();
      if (p && fs.existsSync(p)) execPath = p;
    } catch {
      // ignore
    }
  }
  if (!execPath) {
    // Also scan /ms-playwright dynamically for any installed chromium binary
    try {
      const msDir = '/ms-playwright';
      if (fs.existsSync(msDir)) {
        for (const sub of fs.readdirSync(msDir)) {
          if (sub.includes('chromium')) {
            const shellBin = path.join(msDir, sub, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
            const fullBin = path.join(msDir, sub, 'chrome-linux', 'chrome');
            if (fs.existsSync(shellBin)) {
              execPath = shellBin;
              break;
            }
            if (fs.existsSync(fullBin)) {
              execPath = fullBin;
              break;
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }

  if (!execPath) {
    return {
      available: false,
      reason: 'Headless Chromium binary not found on host.',
      launch: async () => {
        throw new Error('Chromium executable unavailable');
      },
    };
  }

  const chromium = pw.chromium;
  return {
    available: true,
    executablePath: execPath,
    launch: async () =>
      (await chromium.launch({
        executablePath: execPath,
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      })) as Awaited<ReturnType<LoadedBrowserLauncher['launch']>>,
  };
}
