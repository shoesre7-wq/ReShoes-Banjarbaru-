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

export interface StaticAnalysisOutput {
  tests: TestExecutionRecord[];
  findings: AuditFinding[];
  status: AuditExecutionStatus;
  metrics: {
    tscErrors: number;
    eslintErrors: number;
    eslintWarnings: number;
    monolithicFilesCount: number;
    emptyCatchCount: number;
    pythonSyntaxErrors: number;
  };
}

function makeRisk(likelihood: 1 | 2 | 3 | 4 | 5, impact: 1 | 2 | 3 | 4 | 5) {
  const riskScore = likelihood * impact;
  const riskCategory =
    riskScore >= 20 ? 'CRITICAL' : riskScore >= 15 ? 'HIGH' : riskScore >= 8 ? 'MEDIUM' : 'LOW';
  return { riskScore, riskCategory } as const;
}

export async function runStaticAnalysis(
  repo: RepositoryArchitectureReport,
  options?: { skipSubprocessLint?: boolean }
): Promise<StaticAnalysisOutput> {
  const tests: TestExecutionRecord[] = [];
  const findings: AuditFinding[] = [];
  const root = repo.targetRoot;

  let tscErrors = 0;
  let eslintErrors = 0;
  let eslintWarnings = 0;
  let pythonSyntaxErrors = 0;

  const isJsTs =
    repo.technologyStack.primaryLanguages.includes('TypeScript') ||
    repo.technologyStack.primaryLanguages.includes('JavaScript');
  const isPython = repo.technologyStack.primaryLanguages.includes('Python');

  // 1. TypeScript compiler check (JS/TS adapter)
  if (repo.technologyStack.primaryLanguages.includes('TypeScript') && fs.existsSync(path.join(root, 'tsconfig.json'))) {
    const start = Date.now();
    if (options?.skipSubprocessLint) {
      tests.push({
        testId: 'SA-TSC-01',
        dimension: 'code_quality',
        category: 'Type Safety',
        scenario: 'TypeScript Compiler (tsc --noEmit)',
        input: 'tsconfig.json',
        expectedResult: 'Zero type errors',
        actualResult: 'Skipped via fast/nested audit mode',
        status: 'NOT_TESTED',
        evidence: 'Skipped subprocess tsc to prevent recursive execution',
        timestamp: Date.now(),
        durationMs: 0,
      });
    } else {
      const localTsc = path.join(root, 'node_modules', '.bin', 'tsc');
      const tscCmd = fs.existsSync(localTsc) ? localTsc : 'npx';
      const tscArgs = fs.existsSync(localTsc) ? ['--noEmit'] : ['tsc', '--noEmit'];
      try {
        const { stdout, stderr } = await execFileAsync(tscCmd, tscArgs, {
          cwd: root,
          timeout: 45_000,
          maxBuffer: 4 * 1024 * 1024,
        });
        tests.push({
          testId: 'SA-TSC-01',
          dimension: 'code_quality',
          category: 'Type Safety',
          scenario: 'TypeScript strict compilation (tsc --noEmit)',
          input: 'tsconfig.json',
          expectedResult: 'Exit code 0 with zero TypeScript errors',
          actualResult: 'Exit code 0 (0 errors)',
          status: 'PASS',
          evidence: (stdout || stderr || 'tsc --noEmit exited 0 cleanly').slice(0, 600),
          timestamp: Date.now(),
          durationMs: Date.now() - start,
        });
      } catch (err: unknown) {
        const e = err as { stdout?: string; stderr?: string; message?: string; code?: string };
        const output = `${e.stdout ?? ''}\n${e.stderr ?? ''}`.trim();
        const errorLines = output.split(/\r?\n/).filter((l) => /error TS\d+:/i.test(l));
        tscErrors = Math.max(1, errorLines.length);
        const isMissing = e.code === 'ENOENT';
        tests.push({
          testId: 'SA-TSC-01',
          dimension: 'code_quality',
          category: 'Type Safety',
          scenario: 'TypeScript strict compilation (tsc --noEmit)',
          input: 'tsconfig.json',
          expectedResult: 'Exit code 0 with zero TypeScript errors',
          actualResult: isMissing ? 'tsc binary unavailable' : `${tscErrors} TypeScript compiler error(s)`,
          status: isMissing ? 'BLOCKED' : 'FAIL',
          errorDetails: output.slice(0, 1000) || e.message,
          evidence: errorLines.slice(0, 5).join('\n') || output.slice(0, 500),
          timestamp: Date.now(),
          durationMs: Date.now() - start,
        });
        if (!isMissing) {
          const r = makeRisk(4, 4);
          findings.push({
            findingId: 'CQ-TSC-001',
            module: 'TypeScript Compiler',
            dimension: 'code_quality',
            severity: r.riskCategory,
            cvssScore: null,
            likelihood: 4,
            impact: 4,
            riskScore: r.riskScore,
            riskCategory: r.riskCategory,
            riskRationale: 'Type mismatches directly cause build failures or runtime undefined crashes.',
            title: `TypeScript compilation reported ${tscErrors} type error(s)`,
            description: 'Running tsc --noEmit produced compilation diagnostics.',
            symptom: errorLines[0] ?? 'TypeScript check failed',
            rootCause: 'Incompatible types, missing imports, or unannotated properties violating strict tsconfig.',
            affectedFile: errorLines[0]?.split('(')[0] ?? 'tsconfig.json',
            lineNumber: null,
            reproductionSteps: ['Run npx tsc --noEmit in repository root'],
            businessImpact: 'Production build fails and unverified runtime regressions may reach users.',
            technicalImpact: 'Strict type safety guarantees are broken.',
            evidence: [{ type: 'static_analysis', summary: 'tsc --noEmit output', snippet: errorLines.slice(0, 5).join('\n') }],
            remediationStatus: 'UNRESOLVED',
            recommendation: {
              priority: 'HIGH_PRIORITY_FIX',
              problemStatement: `${tscErrors} TypeScript error(s) detected during strict check.`,
              rootCause: 'Type definitions out of sync with implementation.',
              proposedSolution: 'Resolve reported TS diagnostics cleanly without using @ts-ignore.',
              affectedFiles: [errorLines[0]?.split('(')[0] ?? 'tsconfig.json'],
              implementationApproach: 'Fix interfaces and null checks at reported file/line locations.',
              expectedOutcome: 'tsc --noEmit exits with code 0.',
              regressionRisk: 'LOW',
              validationCriteria: 'npm run lint exits 0 with zero TS errors.',
              estimatedEffort: '30m - 2h',
            },
            detectedAt: Date.now(),
          });
        }
      }
    }
  } else {
    tests.push({
      testId: 'SA-TSC-01',
      dimension: 'code_quality',
      category: 'Type Safety',
      scenario: 'TypeScript compiler check',
      input: 'Repository language check',
      expectedResult: 'Applicable only for TypeScript projects',
      actualResult: 'Target does not configure TypeScript',
      status: 'NOT_APPLICABLE',
      evidence: `Languages detected: ${repo.technologyStack.primaryLanguages.join(', ') || 'None'}`,
      timestamp: Date.now(),
      durationMs: 0,
    });
  }

  // 2. ESLint check (JS/TS adapter)
  if (isJsTs && (fs.existsSync(path.join(root, 'eslint.config.js')) || fs.existsSync(path.join(root, 'eslint.config.mjs')))) {
    const start = Date.now();
    if (options?.skipSubprocessLint) {
      tests.push({
        testId: 'SA-ESLINT-01',
        dimension: 'code_quality',
        category: 'Linting & Hooks',
        scenario: 'ESLint static code & React hooks check',
        input: 'eslint.config.js',
        expectedResult: 'Zero ESLint errors',
        actualResult: 'Skipped via fast/nested audit mode',
        status: 'NOT_TESTED',
        evidence: 'Skipped subprocess eslint to prevent recursive execution',
        timestamp: Date.now(),
        durationMs: 0,
      });
    } else {
      const localEslint = path.join(root, 'node_modules', '.bin', 'eslint');
      const cmd = fs.existsSync(localEslint) ? localEslint : 'npx';
      const targets = ['src', 'server', 'server.ts', 'audit-engine'].filter((t) =>
        fs.existsSync(path.join(root, t))
      );
      const args = [...(fs.existsSync(localEslint) ? [] : ['eslint']), ...(targets.length ? targets : ['.']), '--format', 'json'];
      try {
        const { stdout } = await execFileAsync(cmd, args, {
          cwd: root,
          timeout: 60_000,
          maxBuffer: 6 * 1024 * 1024,
        });
        const parsed = JSON.parse(stdout || '[]') as { errorCount: number; warningCount: number; filePath: string }[];
        eslintErrors = parsed.reduce((acc, f) => acc + f.errorCount, 0);
        eslintWarnings = parsed.reduce((acc, f) => acc + f.warningCount, 0);
        tests.push({
          testId: 'SA-ESLINT-01',
          dimension: 'code_quality',
          category: 'Linting & Hooks',
          scenario: 'ESLint static inspection',
          input: targets.join(', ') || '.',
          expectedResult: '0 ESLint errors',
          actualResult: `${eslintErrors} errors, ${eslintWarnings} warnings across ${parsed.length} files`,
          status: eslintErrors > 0 ? 'FAIL' : eslintWarnings > 0 ? 'WARNING' : 'PASS',
          evidence: `Scanned ${parsed.length} files via ESLint JSON reporter`,
          timestamp: Date.now(),
          durationMs: Date.now() - start,
        });
      } catch (err: unknown) {
        const e = err as { stdout?: string; stderr?: string; message?: string };
        try {
          const parsed = JSON.parse(e.stdout || '[]') as {
            errorCount: number;
            warningCount: number;
            filePath: string;
            messages: { ruleId: string; message: string; line: number; severity: number }[];
          }[];
          eslintErrors = parsed.reduce((acc, f) => acc + f.errorCount, 0);
          eslintWarnings = parsed.reduce((acc, f) => acc + f.warningCount, 0);
          const firstBad = parsed.find((f) => f.errorCount > 0);
          tests.push({
            testId: 'SA-ESLINT-01',
            dimension: 'code_quality',
            category: 'Linting & Hooks',
            scenario: 'ESLint static inspection',
            input: targets.join(', ') || '.',
            expectedResult: '0 ESLint errors',
            actualResult: `${eslintErrors} error(s), ${eslintWarnings} warning(s)`,
            status: eslintErrors > 0 ? 'FAIL' : 'WARNING',
            errorDetails: firstBad?.messages[0]?.message,
            evidence: firstBad
              ? `${path.relative(root, firstBad.filePath)}:${firstBad.messages[0]?.line} ${firstBad.messages[0]?.ruleId}`
              : (e.stderr ?? e.message ?? '').slice(0, 400),
            timestamp: Date.now(),
            durationMs: Date.now() - start,
          });
          if (eslintErrors > 0 && firstBad) {
            const r = makeRisk(3, 4);
            findings.push({
              findingId: 'CQ-ESLINT-001',
              module: path.relative(root, firstBad.filePath),
              dimension: 'code_quality',
              severity: r.riskCategory,
              cvssScore: null,
              likelihood: 3,
              impact: 4,
              riskScore: r.riskScore,
              riskCategory: r.riskCategory,
              riskRationale: 'ESLint errors frequently uncover broken React hook ordering, unused bindings, or runtime hazards.',
              title: `ESLint detected ${eslintErrors} error(s) (${eslintWarnings} warning(s))`,
              description: `First violation in ${path.relative(root, firstBad.filePath)} line ${firstBad.messages[0]?.line}: ${firstBad.messages[0]?.message}`,
              symptom: firstBad.messages[0]?.message ?? 'ESLint rule violation',
              rootCause: `Violation of rule ${firstBad.messages[0]?.ruleId ?? 'eslint'}`,
              affectedFile: path.relative(root, firstBad.filePath),
              lineNumber: firstBad.messages[0]?.line ?? null,
              reproductionSteps: ['Run npx eslint src server server.ts'],
              businessImpact: 'Higher risk of stale UI state or memory/render bugs.',
              technicalImpact: 'Static code quality gate fails.',
              evidence: [
                {
                  type: 'static_analysis',
                  summary: 'ESLint JSON finding',
                  file: path.relative(root, firstBad.filePath),
                  line: firstBad.messages[0]?.line,
                  snippet: firstBad.messages[0]?.message,
                },
              ],
              remediationStatus: 'UNRESOLVED',
              recommendation: {
                priority: 'HIGH_PRIORITY_FIX',
                problemStatement: `ESLint reported ${eslintErrors} error(s).`,
                rootCause: 'Rule violations in application source.',
                proposedSolution: 'Fix all reported ESLint errors and verify React hooks rules.',
                affectedFiles: [path.relative(root, firstBad.filePath)],
                implementationApproach: 'Inspect ESLint JSON diagnostics per file and refactor cleanly.',
                expectedOutcome: '0 ESLint errors.',
                regressionRisk: 'LOW',
                validationCriteria: 'npm run lint exits 0.',
                estimatedEffort: '30m',
              },
              detectedAt: Date.now(),
            });
          }
        } catch {
          tests.push({
            testId: 'SA-ESLINT-01',
            dimension: 'code_quality',
            category: 'Linting & Hooks',
            scenario: 'ESLint static inspection',
            input: eslintWarnings.toString(),
            expectedResult: 'ESLint runs cleanly',
            actualResult: 'ESLint failed to execute',
            status: 'BLOCKED',
            errorDetails: (e.stderr ?? e.message ?? '').slice(0, 400),
            evidence: 'ESLint command errored before emitting JSON',
            timestamp: Date.now(),
            durationMs: Date.now() - start,
          });
        }
      }
    }
  }

  // 3. Python syntax check if Python detected
  if (isPython) {
    const start = Date.now();
    const pyFiles = repo.modules.filter((m) => m.language === 'Python').map((m) => path.join(root, m.path));
    if (pyFiles.length > 0) {
      try {
        await execFileAsync('python3', ['-m', 'py_compile', ...pyFiles], { cwd: root, timeout: 20_000 });
        tests.push({
          testId: 'SA-PY-01',
          dimension: 'code_quality',
          category: 'Python Syntax',
          scenario: `Compile check across ${pyFiles.length} Python files`,
          input: `${pyFiles.length} .py files`,
          expectedResult: 'Zero syntax errors',
          actualResult: 'All Python files compiled cleanly',
          status: 'PASS',
          evidence: `python3 -m py_compile succeeded for ${pyFiles.length} file(s)`,
          timestamp: Date.now(),
          durationMs: Date.now() - start,
        });
      } catch (err: unknown) {
        const e = err as { stderr?: string; message?: string };
        pythonSyntaxErrors += 1;
        tests.push({
          testId: 'SA-PY-01',
          dimension: 'code_quality',
          category: 'Python Syntax',
          scenario: `Compile check across ${pyFiles.length} Python files`,
          input: `${pyFiles.length} .py files`,
          expectedResult: 'Zero syntax errors',
          actualResult: 'Python syntax compilation failed',
          status: 'FAIL',
          errorDetails: (e.stderr ?? e.message ?? '').slice(0, 500),
          evidence: 'python3 -m py_compile returned non-zero status',
          timestamp: Date.now(),
          durationMs: Date.now() - start,
        });
      }
    }
  }

  // 4. Architecture & Maintainability heuristics across repository modules
  const monolithicFiles = repo.modules.filter(
    (m) => ['frontend', 'backend'].includes(m.category) && m.lines > 1200
  );
  let emptyCatchCount = 0;
  for (const mod of repo.modules) {
    if (!['frontend', 'backend', 'audit_engine'].includes(mod.category)) continue;
    try {
      const content = fs.readFileSync(path.join(root, mod.path), 'utf8');
      const matches = content.match(/catch\s*(?:\([^)]*\))?\s*\{\s*\}/g);
      if (matches) emptyCatchCount += matches.length;
    } catch {
      // Ignore unreadable file
    }
  }

  tests.push({
    testId: 'SA-ARCH-01',
    dimension: 'code_quality',
    category: 'Architecture & Imports',
    scenario: 'Verify zero circular dependencies and zero broken local imports',
    input: `${repo.dependencyGraph.nodeCount} modules, ${repo.dependencyGraph.edgeCount} dependency edges`,
    expectedResult: '0 circular dependencies, 0 broken imports',
    actualResult: `${repo.dependencyAnalysis.circularDependencies.length} cycles, ${repo.dependencyAnalysis.brokenImports.length} broken imports`,
    status:
      repo.dependencyAnalysis.brokenImports.length > 0
        ? 'FAIL'
        : repo.dependencyAnalysis.circularDependencies.length > 0
          ? 'WARNING'
          : 'PASS',
    evidence: `Dependency graph validated (${repo.dependencyGraph.edgeCount} edges)`,
    timestamp: Date.now(),
    durationMs: 5,
  });

  if (monolithicFiles.length > 0) {
    const r = makeRisk(3, 3);
    const top = [...monolithicFiles].sort((a, b) => b.lines - a.lines)[0];
    findings.push({
      findingId: 'CQ-MONO-001',
      module: top.path,
      dimension: 'code_quality',
      severity: r.riskCategory,
      cvssScore: null,
      likelihood: 3,
      impact: 3,
      riskScore: r.riskScore,
      riskCategory: r.riskCategory,
      riskRationale: 'Large monolithic modules increase coupling, merge conflicts, and client bundle chunk size.',
      title: `${monolithicFiles.length} module(s) exceed 1,200 lines (largest: ${top.path} at ${top.lines} lines)`,
      description: `Monolithic files detected: ${monolithicFiles
        .slice(0, 5)
        .map((f) => `${f.path} (${f.lines}L)`)
        .join(', ')}`,
      symptom: 'Oversized React/Express files combining UI, state orchestration, and domain logic.',
      rootCause: 'Organic feature additions appended into single container screens or router files.',
      affectedFile: top.path,
      lineNumber: 1,
      reproductionSteps: [`Inspect line count of ${top.path} (${top.lines} lines)`],
      businessImpact: 'Slower feature velocity and higher regression risk per UI/API edit.',
      technicalImpact: 'Reduced modularity and larger individual lazy chunks.',
      evidence: [
        {
          type: 'static_analysis',
          summary: 'Module line count scan',
          file: top.path,
          line: 1,
          metadata: { lines: top.lines, bytes: top.bytes },
        },
      ],
      remediationStatus: 'UNRESOLVED',
      recommendation: {
        priority: 'MEDIUM_PRIORITY_FIX',
        problemStatement: `${monolithicFiles.length} source files exceed 1,200 lines.`,
        rootCause: 'Multiple UI sub-views/modals or API handlers reside in single files.',
        proposedSolution: 'Extract modals, form sections, and route groups into focused sub-modules.',
        affectedFiles: monolithicFiles.map((f) => f.path),
        implementationApproach: 'Split screen modals and table views into domain subfolders while keeping public exports stable.',
        expectedOutcome: 'Modules stay under 400–600 lines with clearer separation of concerns.',
        regressionRisk: 'MEDIUM',
        validationCriteria: 'All existing unit/integration tests and lint pass after extraction.',
        estimatedEffort: '4h - 1d',
      },
      detectedAt: Date.now(),
    });
  }

  tests.push({
    testId: 'SA-MAINT-01',
    dimension: 'code_quality',
    category: 'Maintainability',
    scenario: 'Check monolithic modules (>1,200 lines) & silent empty catch blocks',
    input: `${repo.modules.length} repository files`,
    expectedResult: 'Minimal monolithic coupling and explicit error handling',
    actualResult: `${monolithicFiles.length} files >1200L, ${emptyCatchCount} empty catch blocks`,
    status: monolithicFiles.length > 0 || emptyCatchCount > 0 ? 'WARNING' : 'PASS',
    evidence: `Largest modules: ${monolithicFiles.slice(0, 3).map((m) => `${m.path}(${m.lines}L)`).join(', ') || 'None'}`,
    timestamp: Date.now(),
    durationMs: 12,
  });

  const hasFail = tests.some((t) => t.status === 'FAIL');
  const hasWarn = tests.some((t) => t.status === 'WARNING');
  const status: AuditExecutionStatus = hasFail ? 'FAIL' : hasWarn ? 'WARNING' : 'PASS';

  return {
    tests,
    findings,
    status,
    metrics: {
      tscErrors,
      eslintErrors,
      eslintWarnings,
      monolithicFilesCount: monolithicFiles.length,
      emptyCatchCount,
      pythonSyntaxErrors,
    },
  };
}
