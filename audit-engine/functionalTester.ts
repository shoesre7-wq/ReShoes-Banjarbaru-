import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AuditExecutionStatus,
  AuditFinding,
  RepositoryArchitectureReport,
  TestExecutionRecord,
} from './types.ts';

const execFileAsync = promisify(execFile);

export interface FunctionalTestOutput {
  tests: TestExecutionRecord[];
  findings: AuditFinding[];
  status: AuditExecutionStatus;
}

function parseTapSubtests(stdout: string, dimension: 'functional_integrity'): TestExecutionRecord[] {
  const records: TestExecutionRecord[] = [];
  const lines = stdout.split(/\r?\n/);
  let counter = 1;

  for (const line of lines) {
    const okMatch = /^(ok|not ok)\s+\d+\s+-\s+(.+)$/.exec(line.trim());
    if (okMatch) {
      const passed = okMatch[1] === 'ok';
      records.push({
        testId: `FT-UNIT-${String(counter++).padStart(2, '0')}`,
        dimension,
        category: 'Automated Suite',
        scenario: okMatch[2].trim(),
        input: 'Test suite fixture & isolated state',
        expectedResult: 'Assertion passes cleanly',
        actualResult: passed ? 'Passed' : 'Failed',
        status: passed ? 'PASS' : 'FAIL',
        evidence: line.trim(),
        timestamp: Date.now(),
        durationMs: 0,
      });
    }
  }
  return records;
}

async function safeFetch(
  url: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<{ ok: boolean; status: number; bodyText: string; headers: Headers; durationMs: number; error?: string }> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init?.timeoutMs ?? 6000);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    const bodyText = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      bodyText,
      headers: res.headers,
      durationMs: Date.now() - start,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      bodyText: '',
      headers: new Headers(),
      durationMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runFunctionalTesting(
  repo: RepositoryArchitectureReport,
  options: { targetUrl?: string; skipSubprocessTest?: boolean }
): Promise<FunctionalTestOutput> {
  const tests: TestExecutionRecord[] = [];
  const findings: AuditFinding[] = [];
  const root = repo.targetRoot;

  // 1. Run project's own automated unit/integration/business-logic test suite
  const pkgPath = path.join(root, 'package.json');
  const hasPkg = fs.existsSync(pkgPath);
  let testScript = '';
  if (hasPkg) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { scripts?: Record<string, string> };
      testScript = pkg.scripts?.test ?? '';
    } catch {
      testScript = '';
    }
  }

  if (options.skipSubprocessTest) {
    tests.push({
      testId: 'FT-SUITE-00',
      dimension: 'functional_integrity',
      category: 'Automated Suite',
      scenario: 'Execute repository test suite',
      input: testScript || 'npm test',
      expectedResult: 'All automated tests pass',
      actualResult: 'Skipped to avoid recursive test execution inside running test process',
      status: 'NOT_TESTED',
      evidence: 'Nested test execution disabled via options.skipSubprocessTest',
      timestamp: Date.now(),
      durationMs: 0,
    });
  } else if (hasPkg && testScript && !testScript.includes('no test specified')) {
    const start = Date.now();
    try {
      const { stdout, stderr } = await execFileAsync('npm', ['test'], {
        cwd: root,
        timeout: 90_000,
        maxBuffer: 8 * 1024 * 1024,
      });
      const parsed = parseTapSubtests(stdout, 'functional_integrity');
      if (parsed.length > 0) {
        tests.push(...parsed);
      } else {
        tests.push({
          testId: 'FT-SUITE-01',
          dimension: 'functional_integrity',
          category: 'Automated Suite',
          scenario: `Run npm test (${testScript})`,
          input: 'Repository automated test runner',
          expectedResult: 'Exit code 0 with passing assertions',
          actualResult: 'Exited 0 cleanly',
          status: 'PASS',
          evidence: (stdout || stderr || 'npm test exited 0').slice(0, 600),
          timestamp: Date.now(),
          durationMs: Date.now() - start,
        });
      }
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      const parsed = parseTapSubtests(e.stdout ?? '', 'functional_integrity');
      if (parsed.length > 0) {
        tests.push(...parsed);
      } else {
        tests.push({
          testId: 'FT-SUITE-01',
          dimension: 'functional_integrity',
          category: 'Automated Suite',
          scenario: `Run npm test (${testScript})`,
          input: 'Repository automated test runner',
          expectedResult: 'Exit code 0 with passing assertions',
          actualResult: 'Test suite failed',
          status: 'FAIL',
          errorDetails: (e.stderr ?? e.stdout ?? e.message ?? '').slice(0, 800),
          evidence: 'npm test exited non-zero',
          timestamp: Date.now(),
          durationMs: Date.now() - start,
        });
      }
      findings.push({
        findingId: 'FT-FAIL-001',
        module: 'Automated Test Suite',
        dimension: 'functional_integrity',
        severity: 'HIGH',
        cvssScore: null,
        likelihood: 4,
        impact: 4,
        riskScore: 16,
        riskCategory: 'HIGH',
        riskRationale: 'Automated functional test failure proves broken business or integration logic.',
        title: 'Repository automated test suite reported failure(s)',
        description: 'Running npm test exited with non-zero status.',
        symptom: 'One or more test assertions failed.',
        rootCause: (e.stderr ?? e.stdout ?? e.message ?? 'Test failure').slice(0, 300),
        affectedFile: 'tests/',
        lineNumber: null,
        reproductionSteps: ['Run npm test in repository root'],
        businessImpact: 'Core application workflows may fail in production.',
        technicalImpact: 'Regression suite fails.',
        evidence: [{ type: 'test_output', summary: 'npm test output', snippet: (e.stdout ?? e.stderr ?? '').slice(0, 600) }],
        remediationStatus: 'UNRESOLVED',
        recommendation: {
          priority: 'HIGH_PRIORITY_FIX',
          problemStatement: 'Automated functional tests fail.',
          rootCause: 'Broken implementation or outdated test expectation.',
          proposedSolution: 'Debug failing subtests and restore expected contract.',
          affectedFiles: ['tests/'],
          implementationApproach: 'Reproduce locally with npm test and patch root cause.',
          expectedOutcome: '100% passing test suite.',
          regressionRisk: 'LOW',
          validationCriteria: 'npm test exits with code 0.',
          estimatedEffort: '1h',
        },
        detectedAt: Date.now(),
      });
    }
  } else if (repo.technologyStack.primaryLanguages.includes('Python')) {
    const start = Date.now();
    try {
      const { stdout } = await execFileAsync('python3', ['-m', 'pytest', '-q'], {
        cwd: root,
        timeout: 60_000,
      });
      tests.push({
        testId: 'FT-PYTEST-01',
        dimension: 'functional_integrity',
        category: 'Python Automated Suite',
        scenario: 'Execute pytest suite',
        input: 'python3 -m pytest -q',
        expectedResult: 'All Python tests pass',
        actualResult: 'Pytest exited 0',
        status: 'PASS',
        evidence: stdout.slice(0, 500),
        timestamp: Date.now(),
        durationMs: Date.now() - start,
      });
    } catch (err: unknown) {
      const e = err as { stderr?: string; stdout?: string; message?: string };
      const noPytest = (e.stderr ?? '').includes('No module named pytest');
      tests.push({
        testId: 'FT-PYTEST-01',
        dimension: 'functional_integrity',
        category: 'Python Automated Suite',
        scenario: 'Execute pytest suite',
        input: 'python3 -m pytest -q',
        expectedResult: 'All Python tests pass',
        actualResult: noPytest ? 'pytest not installed in runtime' : 'Pytest failed',
        status: noPytest ? 'BLOCKED' : 'FAIL',
        errorDetails: (e.stderr ?? e.stdout ?? e.message ?? '').slice(0, 400),
        evidence: noPytest ? 'Missing python pytest dependency' : 'pytest returned non-zero',
        timestamp: Date.now(),
        durationMs: Date.now() - start,
      });
    }
  } else {
    tests.push({
      testId: 'FT-SUITE-01',
      dimension: 'functional_integrity',
      category: 'Automated Suite',
      scenario: 'Execute repository test suite',
      input: 'package.json scripts.test',
      expectedResult: 'Automated test suite present and passing',
      actualResult: 'No automated test suite configured',
      status: 'WARNING',
      evidence: 'No test runner configured in package.json',
      timestamp: Date.now(),
      durationMs: 0,
    });
  }

  // 2. Live HTTP Functional & Negative API Testing against targetUrl
  const baseUrl = options.targetUrl?.replace(/\/+$/, '');
  if (!baseUrl) {
    tests.push({
      testId: 'FT-HTTP-00',
      dimension: 'functional_integrity',
      category: 'Live API & E2E',
      scenario: 'Live API health, auth, and negative endpoint verification',
      input: 'No targetUrl provided',
      expectedResult: 'Verify live HTTP endpoints',
      actualResult: 'No targetUrl available for live HTTP testing',
      status: 'BLOCKED',
      evidence: 'Provide targetUrl (e.g., http://127.0.0.1:3000) to execute live HTTP checks',
      timestamp: Date.now(),
      durationMs: 0,
    });
  } else {
    // HTML entry point test
    const rootRes = await safeFetch(`${baseUrl}/`);
    tests.push({
      testId: 'FT-HTTP-01',
      dimension: 'functional_integrity',
      category: 'Frontend Entry',
      scenario: 'GET / returns valid HTML application shell',
      input: `GET ${baseUrl}/`,
      expectedResult: 'HTTP 200 with HTML document',
      actualResult: rootRes.error ? `Network error: ${rootRes.error}` : `HTTP ${rootRes.status} (${rootRes.bodyText.length} bytes)`,
      status: rootRes.status === 200 && /<html|<div id="root"/i.test(rootRes.bodyText) ? 'PASS' : rootRes.status === 0 ? 'BLOCKED' : 'FAIL',
      evidence: `Status=${rootRes.status}, Latency=${rootRes.durationMs}ms`,
      timestamp: Date.now(),
      durationMs: rootRes.durationMs,
    });

    if (rootRes.status > 0) {
      // Check health endpoint if mapped or standard
      const healthRoute = repo.routes.find((r) => /\/health$/i.test(r.path))?.path ?? '/api/health';
      const healthRes = await safeFetch(`${baseUrl}${healthRoute}`);
      tests.push({
        testId: 'FT-API-01',
        dimension: 'functional_integrity',
        category: 'API Health',
        scenario: `GET ${healthRoute} returns healthy JSON status`,
        input: `GET ${baseUrl}${healthRoute}`,
        expectedResult: 'HTTP 200 JSON payload',
        actualResult: `HTTP ${healthRes.status}: ${healthRes.bodyText.slice(0, 120)}`,
        status: healthRes.status === 200 ? 'PASS' : 'WARNING',
        evidence: `Latency=${healthRes.durationMs}ms, Content-Type=${healthRes.headers.get('content-type')}`,
        timestamp: Date.now(),
        durationMs: healthRes.durationMs,
      });

      // Negative auth test: protected state endpoint without Bearer token
      const protectedRoute = repo.routes.find((r) => r.authenticatedHint && r.method === 'GET')?.path;
      if (protectedRoute) {
        const unauthRes = await safeFetch(`${baseUrl}${protectedRoute}`);
        tests.push({
          testId: 'FT-AUTH-01',
          dimension: 'functional_integrity',
          category: 'Negative Auth Test',
          scenario: `Unauthenticated request to ${protectedRoute} must be rejected`,
          input: `GET ${baseUrl}${protectedRoute} (no Authorization header)`,
          expectedResult: 'HTTP 401 or 403',
          actualResult: `HTTP ${unauthRes.status}`,
          status: unauthRes.status === 401 || unauthRes.status === 403 ? 'PASS' : 'FAIL',
          evidence: `Response body: ${unauthRes.bodyText.slice(0, 160)}`,
          timestamp: Date.now(),
          durationMs: unauthRes.durationMs,
        });

        // Invalid token test
        const badTokenRes = await safeFetch(`${baseUrl}${protectedRoute}`, {
          headers: { Authorization: 'Bearer invalid.forged.token' },
        });
        tests.push({
          testId: 'FT-AUTH-02',
          dimension: 'functional_integrity',
          category: 'Negative Auth Test',
          scenario: `Malformed Bearer token to ${protectedRoute} must be rejected`,
          input: 'Authorization: Bearer invalid.forged.token',
          expectedResult: 'HTTP 401 or 403',
          actualResult: `HTTP ${badTokenRes.status}`,
          status: badTokenRes.status === 401 || badTokenRes.status === 403 ? 'PASS' : 'FAIL',
          evidence: `Response body: ${badTokenRes.bodyText.slice(0, 160)}`,
          timestamp: Date.now(),
          durationMs: badTokenRes.durationMs,
        });
      }

      // Login empty-credential negative check if /api/auth/login-google or /api/auth/login-email exists
      const loginRoute = repo.routes.find((r) => r.method === 'POST' && /\/login/i.test(r.path))?.path;
      if (loginRoute) {
        const emptyLogin = await safeFetch(`${baseUrl}${loginRoute}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        tests.push({
          testId: 'FT-AUTH-03',
          dimension: 'functional_integrity',
          category: 'Negative Input Test',
          scenario: `Empty login payload to ${loginRoute} must reject access`,
          input: `POST ${loginRoute} body={}`,
          expectedResult: 'HTTP 400, 401, or 403',
          actualResult: `HTTP ${emptyLogin.status}`,
          status: [400, 401, 403].includes(emptyLogin.status) ? 'PASS' : 'FAIL',
          evidence: `Response: ${emptyLogin.bodyText.slice(0, 160)}`,
          timestamp: Date.now(),
          durationMs: emptyLogin.durationMs,
        });
      }

      // Unknown API route 404/401 check (no unhandled 500)
      const notFoundRes = await safeFetch(`${baseUrl}/api/__uwsae_nonexistent_endpoint__`);
      tests.push({
        testId: 'FT-API-02',
        dimension: 'functional_integrity',
        category: 'Boundary & Routing',
        scenario: 'Unknown API route returns structured 401/404 (not crash/500)',
        input: 'GET /api/__uwsae_nonexistent_endpoint__',
        expectedResult: 'HTTP 401 or 404',
        actualResult: `HTTP ${notFoundRes.status}`,
        status: notFoundRes.status === 404 || notFoundRes.status === 401 ? 'PASS' : notFoundRes.status >= 500 ? 'FAIL' : 'WARNING',
        evidence: `Content-Type=${notFoundRes.headers.get('content-type')}, Body=${notFoundRes.bodyText.slice(0, 100)}`,
        timestamp: Date.now(),
        durationMs: notFoundRes.durationMs,
      });
    }
  }

  const hasFail = tests.some((t) => t.status === 'FAIL');
  const hasBlockedAll = tests.every((t) => t.status === 'BLOCKED' || t.status === 'NOT_TESTED');
  const status: AuditExecutionStatus = hasFail
    ? 'FAIL'
    : hasBlockedAll
      ? 'BLOCKED'
      : tests.some((t) => t.status === 'WARNING')
        ? 'WARNING'
        : 'PASS';

  return { tests, findings, status };
}
