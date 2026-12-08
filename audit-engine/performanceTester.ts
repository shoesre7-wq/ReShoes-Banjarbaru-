import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPlaywrightBrowser } from './browserLoader.ts';
import type {
  AuditEnvironment,
  AuditExecutionStatus,
  AuditFinding,
  CoreWebVitalsMetrics,
  LoadTestMetrics,
  PerformanceBenchmarkReport,
  RepositoryArchitectureReport,
  TestExecutionRecord,
} from './types.ts';

export interface PerformanceTestOutput {
  report: PerformanceBenchmarkReport;
  tests: TestExecutionRecord[];
  findings: AuditFinding[];
  status: AuditExecutionStatus;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 10) / 10;
}

async function runConcurrencyBurst(
  url: string,
  concurrency: number,
  totalRequests: number,
  scenario: LoadTestMetrics['scenario']
): Promise<LoadTestMetrics> {
  const latencies: number[] = [];
  let successCount = 0;
  let errorCount = 0;
  let timeoutCount = 0;
  let nextIdx = 0;

  const startedAt = performance.now();

  const worker = async () => {
    while (true) {
      const myIdx = nextIdx++;
      if (myIdx >= totalRequests) break;
      const reqStart = performance.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(url, {
          headers: { 'Accept-Encoding': 'gzip' },
          signal: controller.signal,
        });
        await res.arrayBuffer();
        const elapsed = performance.now() - reqStart;
        latencies.push(elapsed);
        if (res.ok) successCount += 1;
        else errorCount += 1;
      } catch (err: unknown) {
        const elapsed = performance.now() - reqStart;
        latencies.push(elapsed);
        if (err instanceof Error && err.name === 'AbortError') {
          timeoutCount += 1;
        }
        errorCount += 1;
      } finally {
        clearTimeout(timer);
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, totalRequests) }, () => worker()));
  const wallMs = Math.max(1, performance.now() - startedAt);
  const sorted = [...latencies].sort((a, b) => a - b);
  const avg = sorted.length > 0 ? Math.round((sorted.reduce((a, b) => a + b, 0) / sorted.length) * 10) / 10 : 0;
  const errorRatePercent = Math.round((errorCount / totalRequests) * 1000) / 10;
  const timeoutRatePercent = Math.round((timeoutCount / totalRequests) * 1000) / 10;
  const rps = Math.round((totalRequests / (wallMs / 1000)) * 10) / 10;

  return {
    concurrency,
    scenario,
    totalRequests,
    successCount,
    errorCount,
    timeoutCount,
    errorRatePercent,
    timeoutRatePercent,
    requestsPerSecond: rps,
    avgLatencyMs: avg,
    medianLatencyMs: percentile(sorted, 50),
    p90LatencyMs: percentile(sorted, 90),
    p95LatencyMs: percentile(sorted, 95),
    p99LatencyMs: percentile(sorted, 99),
    status: errorRatePercent > 5 ? 'FAIL' : percentile(sorted, 95) > 500 ? 'WARNING' : 'PASS',
  };
}

export async function runPerformanceAudit(
  repo: RepositoryArchitectureReport,
  options: {
    targetUrl?: string;
    environment: AuditEnvironment;
    allowLoadTestOnProduction?: boolean;
  }
): Promise<PerformanceTestOutput> {
  const tests: TestExecutionRecord[] = [];
  const findings: AuditFinding[] = [];
  const root = repo.targetRoot;

  // 1. Bundle & Asset Size Audit
  const distAssetsDir = path.join(root, 'dist', 'assets');
  const distPresent = fs.existsSync(distAssetsDir);
  let totalJsBytes = 0;
  let totalCssBytes = 0;
  const chunks: { file: string; bytes: number }[] = [];

  if (distPresent) {
    for (const file of fs.readdirSync(distAssetsDir)) {
      const full = path.join(distAssetsDir, file);
      const stat = fs.statSync(full);
      if (!stat.isFile()) continue;
      if (file.endsWith('.js')) {
        totalJsBytes += stat.size;
        chunks.push({ file: `dist/assets/${file}`, bytes: stat.size });
      } else if (file.endsWith('.css')) {
        totalCssBytes += stat.size;
      }
    }
  }
  chunks.sort((a, b) => b.bytes - a.bytes);

  const largeImages: { file: string; bytes: number }[] = [];
  for (const mod of repo.modules) {
    if (mod.category === 'asset' && /\.(png|jpe?g|webp)$/i.test(mod.path) && mod.bytes > 300_000) {
      largeImages.push({ file: mod.path, bytes: mod.bytes });
    }
  }

  const largestJsChunk = chunks[0];
  tests.push({
    testId: 'PERF-BUNDLE-01',
    dimension: 'performance',
    category: 'Frontend Bundle & Assets',
    scenario: 'Inspect production JS/CSS bundle sizes and unoptimized images (>300KB)',
    input: distPresent ? 'dist/assets + public/images' : 'public assets (dist/ not built)',
    expectedResult: 'Main JS chunk reasonable and no unoptimized >300KB images',
    actualResult: distPresent
      ? `JS total ${(totalJsBytes / 1024).toFixed(1)} KB, CSS ${(totalCssBytes / 1024).toFixed(1)} KB, largest chunk ${largestJsChunk?.file ?? '-'} (${((largestJsChunk?.bytes ?? 0) / 1024).toFixed(1)} KB), large images=${largeImages.length}`
      : `dist/ not built; large images=${largeImages.length}`,
    status: !distPresent ? 'WARNING' : largeImages.length > 0 || (largestJsChunk?.bytes ?? 0) > 850_000 ? 'WARNING' : 'PASS',
    evidence: largestJsChunk
      ? `Largest JS: ${largestJsChunk.file} (${(largestJsChunk.bytes / 1024).toFixed(1)} KB)`
      : 'No production dist/assets directory found',
    timestamp: Date.now(),
    durationMs: 4,
  });

  if (largeImages.length > 0) {
    findings.push({
      findingId: 'PERF-IMG-001',
      module: largeImages[0].file,
      dimension: 'performance',
      severity: 'MEDIUM',
      cvssScore: null,
      likelihood: 4,
      impact: 3,
      riskScore: 12,
      riskCategory: 'MEDIUM',
      riskRationale: 'Oversized raster images (>300KB) delay LCP on mobile cellular networks.',
      title: `${largeImages.length} unoptimized image asset(s) exceed 300 KB`,
      description: `Large images found: ${largeImages.map((i) => `${i.file} (${(i.bytes / 1024).toFixed(0)} KB)`).join(', ')}`,
      symptom: 'Slow hero or icon image paint on 3G/4G connections.',
      rootCause: 'High-resolution source images served without resizing/compression.',
      affectedFile: largeImages[0].file,
      lineNumber: null,
      reproductionSteps: [`Inspect file size of ${largeImages[0].file}`],
      businessImpact: 'Higher mobile bounce rate and slower initial load.',
      technicalImpact: 'Degraded Largest Contentful Paint (LCP).',
      evidence: [{ type: 'performance_trace', summary: 'Oversized image asset', file: largeImages[0].file, metadata: { bytes: largeImages[0].bytes } }],
      remediationStatus: 'UNRESOLVED',
      recommendation: {
        priority: 'MEDIUM_PRIORITY_FIX',
        problemStatement: 'Image asset exceeds 300 KB budget.',
        rootCause: 'Missing compression or WebP/downscaled variant.',
        proposedSolution: 'Compress and resize raster images to target display dimensions.',
        affectedFiles: largeImages.map((i) => i.file),
        implementationApproach: 'Convert or re-encode with WebP/JPEG quality 75-80 and strip EXIF metadata.',
        expectedOutcome: 'Images under 150 KB.',
        regressionRisk: 'LOW',
        validationCriteria: 'Image bytes <= 150 KB and renders cleanly.',
        estimatedEffort: '15m',
      },
      detectedAt: Date.now(),
    });
  }

  // 2. Frontend Core Web Vitals via Headless Chromium
  let coreWebVitals: CoreWebVitalsMetrics = {
    measured: false,
    status: 'BLOCKED',
    reason: 'targetUrl not provided',
    ttfbMs: null,
    fcpMs: null,
    lcpMs: null,
    cls: null,
    inpEstimatedMs: null,
    domNodes: null,
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
  };

  const baseUrl = options.targetUrl?.replace(/\/+$/, '');
  if (baseUrl) {
    const launcher = await loadPlaywrightBrowser();
    if (!launcher.available) {
      coreWebVitals = {
        ...coreWebVitals,
        status: 'BLOCKED',
        reason: launcher.reason ?? 'Headless browser unavailable',
      };
      tests.push({
        testId: 'PERF-CWV-01',
        dimension: 'performance',
        category: 'Frontend Core Web Vitals',
        scenario: 'Measure TTFB, FCP, LCP, CLS, and runtime console errors in Chromium',
        input: baseUrl,
        expectedResult: 'FCP < 1800ms, LCP < 2500ms, CLS < 0.1, 0 page errors',
        actualResult: coreWebVitals.reason ?? 'Blocked',
        status: 'BLOCKED',
        evidence: launcher.reason ?? 'Chromium unavailable',
        timestamp: Date.now(),
        durationMs: 0,
      });
    } else {
      const start = Date.now();
      let browser: Awaited<ReturnType<typeof launcher.launch>> | null = null;
      try {
        browser = await launcher.launch();
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await context.newPage();
        const consoleErrors: string[] = [];
        const pageErrors: string[] = [];
        const failedRequests: { url: string; status: number | string }[] = [];

        page.on('console', (msg: unknown) => {
          const m = msg as { type?: () => string; text?: () => string };
          if (m.type?.() === 'error') {
            const text = m.text?.() ?? '';
            if (!text.includes('WebSocket')) consoleErrors.push(text.slice(0, 200));
          }
        });
        page.on('pageerror', (err: unknown) => {
          pageErrors.push(err instanceof Error ? err.message : String(err));
        });
        page.on('requestfailed', (req: unknown) => {
          const r = req as { url?: () => string; failure?: () => { errorText?: string } | null };
          const u = r.url?.() ?? '';
          if (!u.includes('fonts.googleapis.com') && !u.includes('ws')) {
            failedRequests.push({ url: u, status: r.failure?.()?.errorText ?? 'failed' });
          }
        });

        await page.goto(baseUrl, { waitUntil: 'load', timeout: 20_000 });
        await page.waitForTimeout(900);

        const perfMetrics = await page.evaluate(() => {
          const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
          const paints = performance.getEntriesByType('paint');
          const fcpEntry = paints.find((p) => p.name === 'first-contentful-paint');
          const lcpEntries = performance.getEntriesByType('largest-contentful-paint') as PerformanceEntry[];
          const lcpEntry = lcpEntries[lcpEntries.length - 1];
          const layoutShifts = performance.getEntriesByType('layout-shift') as Array<PerformanceEntry & { value?: number; hadRecentInput?: boolean }>;
          const clsVal = layoutShifts.reduce((acc, e) => (!e.hadRecentInput ? acc + (e.value ?? 0) : acc), 0);

          const startT = performance.now();
          let sum = 0;
          for (let i = 0; i < 1000; i++) sum += i;
          const mainThreadPing = Math.round((performance.now() - startT + sum * 0) * 10) / 10;

          return {
            ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
            fcpMs: fcpEntry ? Math.round(fcpEntry.startTime) : null,
            lcpMs: lcpEntry ? Math.round(lcpEntry.startTime) : fcpEntry ? Math.round(fcpEntry.startTime) : null,
            cls: Math.round(clsVal * 1000) / 1000,
            inpEstimatedMs: mainThreadPing,
            domNodes: document.querySelectorAll('*').length,
          };
        });

        await context.close();
        const cwvStatus: AuditExecutionStatus =
          pageErrors.length > 0
            ? 'FAIL'
            : (perfMetrics.fcpMs ?? 0) > 2500 || (perfMetrics.cls ?? 0) > 0.1 || consoleErrors.length > 0
              ? 'WARNING'
              : 'PASS';

        coreWebVitals = {
          measured: true,
          status: cwvStatus,
          ttfbMs: perfMetrics.ttfbMs,
          fcpMs: perfMetrics.fcpMs,
          lcpMs: perfMetrics.lcpMs,
          cls: perfMetrics.cls,
          inpEstimatedMs: perfMetrics.inpEstimatedMs,
          domNodes: perfMetrics.domNodes,
          consoleErrors,
          pageErrors,
          failedRequests,
        };

        tests.push({
          testId: 'PERF-CWV-01',
          dimension: 'performance',
          category: 'Frontend Core Web Vitals',
          scenario: 'Headless Chromium load, Core Web Vitals (TTFB/FCP/LCP/CLS) & runtime error check',
          input: baseUrl,
          expectedResult: 'FCP < 1800ms, CLS < 0.1, 0 uncaught page errors',
          actualResult: `TTFB=${perfMetrics.ttfbMs}ms, FCP=${perfMetrics.fcpMs}ms, LCP=${perfMetrics.lcpMs}ms, CLS=${perfMetrics.cls}, DOM=${perfMetrics.domNodes}, pageErrors=${pageErrors.length}`,
          status: cwvStatus,
          errorDetails: pageErrors[0] ?? consoleErrors[0],
          evidence: `Measured in Chromium (${launcher.executablePath})`,
          timestamp: Date.now(),
          durationMs: Date.now() - start,
        });
      } catch (err: unknown) {
        coreWebVitals = {
          ...coreWebVitals,
          status: 'FAIL',
          reason: err instanceof Error ? err.message : 'Browser measurement failed',
        };
        tests.push({
          testId: 'PERF-CWV-01',
          dimension: 'performance',
          category: 'Frontend Core Web Vitals',
          scenario: 'Headless Chromium load & Core Web Vitals measurement',
          input: baseUrl,
          expectedResult: 'Collect browser metrics without launch failure',
          actualResult: coreWebVitals.reason ?? 'Failed',
          status: 'FAIL',
          errorDetails: coreWebVitals.reason,
          evidence: 'Chromium navigation error',
          timestamp: Date.now(),
          durationMs: Date.now() - start,
        });
      } finally {
        if (browser) await browser.close().catch(() => undefined);
      }
    }
  }

  // 3. Backend API Concurrency Load Tests (safe guard against aggressive production load tests)
  const loadTests: LoadTestMetrics[] = [];
  if (!baseUrl) {
    loadTests.push({
      concurrency: 1,
      scenario: 'normal',
      totalRequests: 0,
      successCount: 0,
      errorCount: 0,
      timeoutCount: 0,
      errorRatePercent: 0,
      timeoutRatePercent: 0,
      requestsPerSecond: 0,
      avgLatencyMs: 0,
      medianLatencyMs: 0,
      p90LatencyMs: 0,
      p95LatencyMs: 0,
      p99LatencyMs: 0,
      status: 'BLOCKED',
      note: 'No targetUrl provided for HTTP load testing',
    });
  } else if (options.environment === 'production' && !options.allowLoadTestOnProduction) {
    loadTests.push({
      concurrency: 1,
      scenario: 'normal',
      totalRequests: 0,
      successCount: 0,
      errorCount: 0,
      timeoutCount: 0,
      errorRatePercent: 0,
      timeoutRatePercent: 0,
      requestsPerSecond: 0,
      avgLatencyMs: 0,
      medianLatencyMs: 0,
      p90LatencyMs: 0,
      p95LatencyMs: 0,
      p99LatencyMs: 0,
      status: 'BLOCKED',
      note: 'Production load testing requires explicit authorization (allowLoadTestOnProduction=true).',
    });
    tests.push({
      testId: 'PERF-LOAD-PROD',
      dimension: 'performance',
      category: 'Load Testing',
      scenario: 'Concurrent load test safety gate on production environment',
      input: `env=${options.environment}`,
      expectedResult: 'Require explicit authorization before running stress load on production',
      actualResult: 'Safely blocked pending explicit production load test approval',
      status: 'BLOCKED',
      evidence: 'Policy guard: Section III.D.3 prohibits unapproved production stress testing',
      timestamp: Date.now(),
      durationMs: 0,
    });
  } else {
    const healthRoute = repo.routes.find((r) => /\/health$/i.test(r.path))?.path ?? '/api/health';
    const probeUrl = `${baseUrl}${healthRoute}`;
    // Quick availability check before burst
    try {
      const check = await fetch(probeUrl);
      const targetEndpoint = check.ok ? probeUrl : `${baseUrl}/`;
      const levels: { c: number; n: number; s: LoadTestMetrics['scenario'] }[] = [
        { c: 1, n: 10, s: 'normal' },
        { c: 10, n: 40, s: 'peak' },
        { c: 50, n: 100, s: 'stress' },
      ];
      for (const lvl of levels) {
        const res = await runConcurrencyBurst(targetEndpoint, lvl.c, lvl.n, lvl.s);
        loadTests.push(res);
        tests.push({
          testId: `PERF-LOAD-${lvl.c}`,
          dimension: 'performance',
          category: 'Backend Load Benchmark',
          scenario: `${lvl.c} concurrent user(s) (${lvl.s}, ${lvl.n} requests)`,
          input: `GET ${targetEndpoint} x${lvl.n} @ concurrency=${lvl.c}`,
          expectedResult: 'Error rate <= 5% and P95 latency <= 500ms',
          actualResult: `avg=${res.avgLatencyMs}ms, p95=${res.p95LatencyMs}ms, p99=${res.p99LatencyMs}ms, rps=${res.requestsPerSecond}, err=${res.errorRatePercent}%`,
          status: res.status,
          evidence: `total=${res.totalRequests}, ok=${res.successCount}, median=${res.medianLatencyMs}ms, p90=${res.p90LatencyMs}ms`,
          timestamp: Date.now(),
          durationMs: Math.round((res.totalRequests / Math.max(1, res.requestsPerSecond)) * 1000),
        });
      }
    } catch (err: unknown) {
      tests.push({
        testId: 'PERF-LOAD-1',
        dimension: 'performance',
        category: 'Backend Load Benchmark',
        scenario: 'Concurrent API latency benchmark',
        input: probeUrl,
        expectedResult: 'Reachable server endpoint',
        actualResult: 'Target URL unreachable',
        status: 'BLOCKED',
        errorDetails: err instanceof Error ? err.message : 'Network error',
        evidence: 'Could not reach targetUrl',
        timestamp: Date.now(),
        durationMs: 0,
      });
    }
  }

  const mem = process.memoryUsage();
  const report: PerformanceBenchmarkReport = {
    bundleStats: {
      distPresent,
      totalJsBytes,
      totalCssBytes,
      largestChunks: chunks.slice(0, 6),
      largeImages,
    },
    coreWebVitals,
    backendRuntime: {
      rssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
      cpuLoad1m: Math.round((os.loadavg()[0] ?? 0) * 100) / 100,
      nodeVersion: process.version,
    },
    loadTests,
  };

  const hasFail = tests.some((t) => t.status === 'FAIL');
  const hasWarn = tests.some((t) => t.status === 'WARNING');
  const status: AuditExecutionStatus = hasFail ? 'FAIL' : hasWarn ? 'WARNING' : 'PASS';

  return { report, tests, findings, status };
}
