import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { runAccessibilityAndCompatibilityAudit } from './accessibilityCompatibilityAuditor.ts';
import { runApiDbAndReliabilityAudit } from './apiDbReliabilityAuditor.ts';
import { runDeploymentReadinessAudit } from './deploymentAuditor.ts';
import { computeAuditComparison, listAuditHistory, loadAuditReport, saveAuditReport } from './historyStore.ts';
import { generateIntelligenceInsights, generateReportSections } from './intelligenceEngine.ts';
import { runPerformanceAudit } from './performanceTester.ts';
import { scanRepository } from './repositoryScanner.ts';
import { computeOverallAuditSummary, computeDimensionResult } from './scoringRiskEngine.ts';
import { runSecurityAudit } from './securityAuditor.ts';
import { runStaticAnalysis } from './staticAnalyzer.ts';
import { runFunctionalTesting } from './functionalTester.ts';
import {
  type AccessibilitySummaryReport,
  type AuditDimensionId,
  type AuditExecutionLog,
  type AuditFinding,
  type AuditReport,
  type AuditRunConfig,
  type CompatibilityMatrixReport,
  type DimensionAuditResult,
  type PerformanceBenchmarkReport,
  type TestExecutionRecord,
  UWSAE_DIMENSION_WEIGHTS,
} from './types.ts';

export type RunnerLifecycleStatus = 'IDLE' | 'RUNNING' | 'PAUSED' | 'STOPPED' | 'COMPLETED' | 'ERROR';

export interface ActiveAuditJobState {
  jobId: string | null;
  status: RunnerLifecycleStatus;
  progressPercent: number;
  currentPhase: string;
  logs: AuditExecutionLog[];
  latestReportId: string | null;
  error?: string;
}

class AuditExecutionManager {
  private status: RunnerLifecycleStatus = 'IDLE';
  private jobId: string | null = null;
  private progressPercent = 0;
  private currentPhase = 'Idle';
  private logs: AuditExecutionLog[] = [];
  private latestReportId: string | null = null;
  private error?: string;
  private pauseRequested = false;
  private stopRequested = false;
  private resumeResolvers: Array<() => void> = [];
  private activePromise: Promise<AuditReport> | null = null;

  public getJobState(): ActiveAuditJobState {
    return {
      jobId: this.jobId,
      status: this.status,
      progressPercent: this.progressPercent,
      currentPhase: this.currentPhase,
      logs: this.logs.slice(-120),
      latestReportId: this.latestReportId,
      error: this.error,
    };
  }

  public pause(): { ok: boolean; status: RunnerLifecycleStatus } {
    if (this.status === 'RUNNING') {
      this.pauseRequested = true;
      this.status = 'PAUSED';
      this.log('EXECUTION', 'WARN', 'Audit dijeda oleh pengguna.');
      return { ok: true, status: this.status };
    }
    return { ok: false, status: this.status };
  }

  public resume(): { ok: boolean; status: RunnerLifecycleStatus } {
    if (this.status === 'PAUSED') {
      this.pauseRequested = false;
      this.status = 'RUNNING';
      this.log('EXECUTION', 'INFO', 'Audit dilanjutkan kembali.');
      while (this.resumeResolvers.length > 0) {
        const resolve = this.resumeResolvers.shift();
        resolve?.();
      }
      return { ok: true, status: this.status };
    }
    return { ok: false, status: this.status };
  }

  public stop(): { ok: boolean; status: RunnerLifecycleStatus } {
    if (this.status === 'RUNNING' || this.status === 'PAUSED') {
      this.stopRequested = true;
      this.pauseRequested = false;
      this.status = 'STOPPED';
      this.log('EXECUTION', 'WARN', 'Permintaan penghentian audit diterima.');
      while (this.resumeResolvers.length > 0) {
        const resolve = this.resumeResolvers.shift();
        resolve?.();
      }
      return { ok: true, status: this.status };
    }
    return { ok: false, status: this.status };
  }

  private log(phase: string, level: AuditExecutionLog['level'], message: string) {
    this.logs.push({ timestamp: Date.now(), phase, level, message });
  }

  private async checkpoint(phase: string, progress: number) {
    this.currentPhase = phase;
    this.progressPercent = progress;
    if (this.stopRequested) {
      throw new Error('AUDIT_STOPPED_BY_USER');
    }
    if (this.pauseRequested) {
      await new Promise<void>((resolve) => {
        this.resumeResolvers.push(resolve);
      });
      if (this.stopRequested) {
        throw new Error('AUDIT_STOPPED_BY_USER');
      }
    }
  }

  public async executeAudit(
    config: AuditRunConfig,
    runtimeOpts?: {
      persistHistory?: boolean;
      historyRoot?: string;
      skipSubprocessLint?: boolean;
      skipSubprocessTest?: boolean;
      skipNpmAudit?: boolean;
    }
  ): Promise<AuditReport> {
    if (this.activePromise && (this.status === 'RUNNING' || this.status === 'PAUSED')) {
      return this.activePromise;
    }

    const runPromise = this.runInternal(config, runtimeOpts);
    this.activePromise = runPromise;
    try {
      return await runPromise;
    } finally {
      this.activePromise = null;
    }
  }

  private async runInternal(
    config: AuditRunConfig,
    runtimeOpts?: {
      persistHistory?: boolean;
      historyRoot?: string;
      skipSubprocessLint?: boolean;
      skipSubprocessTest?: boolean;
      skipNpmAudit?: boolean;
    }
  ): Promise<AuditReport> {
    const startedAt = Date.now();
    const auditId = `uwsae_${new Date(startedAt).toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}_${randomUUID().slice(0, 6)}`;
    const historyRoot = path.resolve(runtimeOpts?.historyRoot ?? config.targetPath);

    this.jobId = auditId;
    this.status = 'RUNNING';
    this.progressPercent = 2;
    this.currentPhase = 'PHASE 1 — DISCOVERY';
    this.error = undefined;
    this.pauseRequested = false;
    this.stopRequested = false;
    this.logs = [];

    const selectedDims = new Set<AuditDimensionId>(
      config.modules && config.modules.length > 0
        ? config.modules
        : UWSAE_DIMENSION_WEIGHTS.map((w) => w.id)
    );

    const allTests: TestExecutionRecord[] = [];
    const allFindings: AuditFinding[] = [];
    const dimDurations = new Map<AuditDimensionId, number>();

    try {
      // PHASE 1: DISCOVERY
      await this.checkpoint('PHASE 1 — DISCOVERY', 10);
      this.log('PHASE 1 — DISCOVERY', 'INFO', `Memindai repositori target: ${config.targetPath}`);
      const repo = scanRepository(config.targetPath);
      this.log(
        'PHASE 1 — DISCOVERY',
        'SUCCESS',
        `Terdeteksi ${repo.totalFiles} file (${repo.totalLines} baris), ${repo.routes.length} rute API, stack: ${repo.technologyStack.primaryLanguages.join(', ') || 'Unknown'}.`
      );

      // PHASE 2: STATIC INSPECTION
      if (selectedDims.has('code_quality')) {
        await this.checkpoint('PHASE 2 — STATIC INSPECTION', 22);
        const t0 = Date.now();
        this.log('PHASE 2 — STATIC INSPECTION', 'INFO', 'Menjalankan Static Analysis (tsc, ESLint, dependency & maintainability checks)...');
        const staticRes = await runStaticAnalysis(repo, { skipSubprocessLint: runtimeOpts?.skipSubprocessLint });
        allTests.push(...staticRes.tests);
        allFindings.push(...staticRes.findings);
        dimDurations.set('code_quality', Date.now() - t0);
        this.log('PHASE 2 — STATIC INSPECTION', 'SUCCESS', `Static analysis selesai (${staticRes.tests.length} pemeriksaan).`);
      }

      // PHASE 3: DYNAMIC & FUNCTIONAL + API/DB + RELIABILITY
      if (selectedDims.has('functional_integrity')) {
        await this.checkpoint('PHASE 3 — DYNAMIC TESTING', 38);
        const t0 = Date.now();
        this.log('PHASE 3 — DYNAMIC TESTING', 'INFO', 'Menjalankan Functional & Live HTTP API Negative/Auth tests...');
        const funcRes = await runFunctionalTesting(repo, {
          targetUrl: config.targetUrl,
          skipSubprocessTest: runtimeOpts?.skipSubprocessTest,
        });
        allTests.push(...funcRes.tests);
        allFindings.push(...funcRes.findings);
        dimDurations.set('functional_integrity', Date.now() - t0);
        this.log('PHASE 3 — DYNAMIC TESTING', 'SUCCESS', `Functional testing selesai (${funcRes.tests.length} skenario).`);
      }

      if (selectedDims.has('functional_integrity') || selectedDims.has('reliability') || selectedDims.has('security')) {
        await this.checkpoint('PHASE 3B — API, DB & RELIABILITY', 50);
        const t0 = Date.now();
        this.log('PHASE 3B — API, DB & RELIABILITY', 'INFO', 'Mengaudit integrasi API, DB (SQLite/Supabase/Firestore), & ketahanan error...');
        const apiRelRes = await runApiDbAndReliabilityAudit(repo, { targetUrl: config.targetUrl });
        if (selectedDims.has('functional_integrity')) {
          allTests.push(...apiRelRes.apiDbTests.filter((t) => t.dimension === 'functional_integrity'));
        }
        if (selectedDims.has('security')) {
          allTests.push(...apiRelRes.apiDbTests.filter((t) => t.dimension === 'security'));
        }
        if (selectedDims.has('reliability')) {
          allTests.push(...apiRelRes.reliabilityTests);
          allFindings.push(...apiRelRes.findings.filter((f) => f.dimension === 'reliability'));
          dimDurations.set('reliability', Date.now() - t0);
        }
      }

      // PHASE 4: PERFORMANCE & SECURITY
      let performanceReport: PerformanceBenchmarkReport = {
        bundleStats: { distPresent: false, totalJsBytes: 0, totalCssBytes: 0, largestChunks: [], largeImages: [] },
        coreWebVitals: {
          measured: false,
          status: 'NOT_TESTED',
          reason: 'Dimensi Performance tidak dipilih',
          ttfbMs: null,
          fcpMs: null,
          lcpMs: null,
          cls: null,
          inpEstimatedMs: null,
          domNodes: null,
          consoleErrors: [],
          pageErrors: [],
          failedRequests: [],
        },
        backendRuntime: { rssMb: 0, heapUsedMb: 0, cpuLoad1m: 0, nodeVersion: process.version },
        loadTests: [],
      };

      if (selectedDims.has('performance')) {
        await this.checkpoint('PHASE 4A — PERFORMANCE BENCHMARK', 64);
        const t0 = Date.now();
        this.log('PHASE 4A — PERFORMANCE BENCHMARK', 'INFO', 'Mengukur ukuran bundle, Core Web Vitals & latensi konkurensi...');
        const perfRes = await runPerformanceAudit(repo, {
          targetUrl: config.targetUrl,
          environment: config.environment,
          allowLoadTestOnProduction: config.allowLoadTestOnProduction,
        });
        performanceReport = perfRes.report;
        allTests.push(...perfRes.tests);
        allFindings.push(...perfRes.findings);
        dimDurations.set('performance', Date.now() - t0);
        this.log('PHASE 4A — PERFORMANCE BENCHMARK', 'SUCCESS', `Performance audit selesai.`);
      }

      if (selectedDims.has('security')) {
        await this.checkpoint('PHASE 4B — SECURITY AUDIT', 76);
        const t0 = Date.now();
        this.log('PHASE 4B — SECURITY AUDIT', 'INFO', 'Menjalankan OWASP SAST scan, dependency audit & inspeksi security headers...');
        const secRes = await runSecurityAudit(repo, {
          targetUrl: config.targetUrl,
          skipNpmAudit: runtimeOpts?.skipNpmAudit,
        });
        allTests.push(...secRes.tests);
        allFindings.push(...secRes.findings);
        dimDurations.set('security', Date.now() - t0);
        this.log('PHASE 4B — SECURITY AUDIT', 'SUCCESS', `Security audit selesai (${secRes.findings.length} temuan).`);
      }

      // PHASE 5: ACCESSIBILITY & COMPATIBILITY
      let accessibilityReport: AccessibilitySummaryReport = {
        wcagTarget: 'WCAG 2.2 AA',
        automatedScanner: 'Not executed',
        manualChecksRequired: [],
        staticMetrics: {
          hasHtmlLang: false,
          hasViewportMeta: false,
          hasPageTitle: false,
          imgMissingAltCount: 0,
          iconButtonsMissingLabelCount: 0,
          inputsMissingLabelCount: 0,
          outlineNoneWithoutFocusVisibleCount: 0,
          tabularNumsUsageCount: 0,
        },
        domAudit: {
          executed: false,
          status: 'NOT_TESTED',
          imagesWithoutAlt: null,
          buttonsWithoutAccessibleName: null,
          inputsWithoutLabel: null,
          headingSkips: null,
          focusableCount: null,
          keyboardTabVerified: false,
        },
      };
      let compatibilityReport: CompatibilityMatrixReport = {
        browserEngine: 'Not executed',
        browserAvailable: false,
        osPlatform: process.platform,
        viewports: [],
        desktopBrowsers: [],
        mobileBrowsers: [],
      };

      if (selectedDims.has('accessibility') || selectedDims.has('compatibility')) {
        await this.checkpoint('PHASE 5 — ACCESSIBILITY & COMPATIBILITY', 86);
        const t0 = Date.now();
        this.log('PHASE 5 — ACCESSIBILITY & COMPATIBILITY', 'INFO', 'Menguji WCAG 2.2 AA & matriks breakpoint responsif 320px–1920px...');
        const acRes = await runAccessibilityAndCompatibilityAudit(repo, {
          targetUrl: config.targetUrl,
          captureScreenshots: config.captureScreenshots,
          auditId,
        });
        accessibilityReport = acRes.accessibility;
        compatibilityReport = acRes.compatibility;
        if (selectedDims.has('accessibility')) {
          allTests.push(...acRes.accessibilityTests);
          allFindings.push(...acRes.findings.filter((f) => f.dimension === 'accessibility'));
          dimDurations.set('accessibility', Date.now() - t0);
        }
        if (selectedDims.has('compatibility')) {
          allTests.push(...acRes.compatibilityTests);
          allFindings.push(...acRes.findings.filter((f) => f.dimension === 'compatibility'));
          dimDurations.set('compatibility', Date.now() - t0);
        }
        this.log('PHASE 5 — ACCESSIBILITY & COMPATIBILITY', 'SUCCESS', `Uji aksesibilitas & kompatibilitas selesai.`);
      }

      // DEPLOYMENT READINESS
      if (selectedDims.has('deployment_readiness')) {
        await this.checkpoint('PHASE 5B — DEPLOYMENT READINESS', 92);
        const t0 = Date.now();
        const depRes = runDeploymentReadinessAudit(repo, {
          environment: config.environment,
          targetUrl: config.targetUrl,
        });
        allTests.push(...depRes.tests);
        allFindings.push(...depRes.findings);
        dimDurations.set('deployment_readiness', Date.now() - t0);
      }

      // PHASE 6–8: SCORING, INTELLIGENCE, COMPARISON & REPORT BUILD
      await this.checkpoint('PHASE 6-8 — SCORING & INTELLIGENCE', 97);
      const dimensions: DimensionAuditResult[] = UWSAE_DIMENSION_WEIGHTS.map((w) =>
        computeDimensionResult({
          dimension: w.id,
          tests: allTests,
          findings: allFindings,
          durationMs: dimDurations.get(w.id) ?? 0,
          executed: selectedDims.has(w.id),
        })
      );

      const overall = computeOverallAuditSummary(dimensions, allFindings);

      const history = listAuditHistory(historyRoot);
      const comparisonTargetId = config.retestOfAuditId || history[0]?.auditId;
      const previousReport = comparisonTargetId ? loadAuditReport(historyRoot, comparisonTargetId) : null;
      const comparison = computeAuditComparison(previousReport, {
        overallScore: overall.overallScore,
        dimensions,
        findings: allFindings,
      });

      const completedAt = Date.now();
      const baseReport: Omit<AuditReport, 'intelligence' | 'reportSections'> = {
        auditId,
        createdAt: startedAt,
        completedAt,
        durationMs: completedAt - startedAt,
        config,
        overallScore: overall.overallScore,
        classification: overall.classification,
        coveragePercent: overall.coveragePercent,
        confidencePercent: overall.confidencePercent,
        productionReadiness: overall.productionReadiness,
        productionReadinessReason: overall.productionReadinessReason,
        criticalBlockersCount: overall.criticalBlockersCount,
        counts: {
          totalTests: allTests.length,
          passed: allTests.filter((t) => t.status === 'PASS').length,
          failed: allTests.filter((t) => t.status === 'FAIL').length,
          warnings: allTests.filter((t) => t.status === 'WARNING').length,
          blocked: allTests.filter((t) => t.status === 'BLOCKED').length,
          notTested: allTests.filter((t) => t.status === 'NOT_TESTED').length,
          notApplicable: allTests.filter((t) => t.status === 'NOT_APPLICABLE').length,
          totalFindings: allFindings.length,
          criticalFindings: allFindings.filter((f) => f.severity === 'CRITICAL').length,
          highFindings: allFindings.filter((f) => f.severity === 'HIGH').length,
          mediumFindings: allFindings.filter((f) => f.severity === 'MEDIUM').length,
          lowFindings: allFindings.filter((f) => f.severity === 'LOW').length,
          untestedModules: dimensions.filter((d) => d.status === 'NOT_TESTED' || d.status === 'BLOCKED').length,
        },
        weightingMethodology:
          'Weighted Score = Σ (Dimension Score × Normalized Executed Weight): Functional 25%, Security 20%, Performance 15%, Code Quality 10%, Reliability 10%, Accessibility 8%, Compatibility 7%, Deployment 5%. Critical blockers override Production Readiness.',
        dimensions,
        repository: repo,
        tests: allTests,
        findings: allFindings,
        performance: performanceReport,
        accessibility: accessibilityReport,
        compatibility: compatibilityReport,
        comparison,
        logs: [...this.logs],
      };

      const intelligence = generateIntelligenceInsights(baseReport);
      const reportWithoutSections = { ...baseReport, intelligence };
      const reportSections = generateReportSections(reportWithoutSections);
      const finalReport: AuditReport = {
        ...reportWithoutSections,
        reportSections,
      };

      if (runtimeOpts?.persistHistory !== false) {
        saveAuditReport(historyRoot, finalReport);
      }

      this.status = 'COMPLETED';
      this.progressPercent = 100;
      this.currentPhase = 'COMPLETED';
      this.latestReportId = finalReport.auditId;
      this.log(
        'COMPLETED',
        'SUCCESS',
        `Audit selesai (${finalReport.durationMs}ms). Skor: ${finalReport.overallScore ?? 'N/A'}/100 (${finalReport.classification}), Readiness: ${finalReport.productionReadiness}.`
      );
      finalReport.logs = [...this.logs];
      if (runtimeOpts?.persistHistory !== false) {
        saveAuditReport(historyRoot, finalReport);
      }

      return finalReport;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Audit execution failed';
      if (msg === 'AUDIT_STOPPED_BY_USER') {
        this.status = 'STOPPED';
        this.currentPhase = 'STOPPED';
        this.log('STOPPED', 'WARN', 'Audit dihentikan sebelum selesai.');
      } else {
        this.status = 'ERROR';
        this.currentPhase = 'ERROR';
        this.error = msg;
        this.log('ERROR', 'ERROR', msg);
      }
      throw err;
    }
  }
}

export const uwsaeRunner = new AuditExecutionManager();
