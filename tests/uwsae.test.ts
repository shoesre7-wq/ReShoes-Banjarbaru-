import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { uwsaeRunner } from '../audit-engine/auditRunner.ts';
import { computeAuditComparison } from '../audit-engine/historyStore.ts';
import { scanRepository } from '../audit-engine/repositoryScanner.ts';
import { exportAuditAsCsv, exportAuditAsHtml, exportAuditAsJson, exportAuditAsPdfBuffer } from '../audit-engine/reportExporter.ts';
import { computeDimensionResult, computeOverallAuditSummary } from '../audit-engine/scoringRiskEngine.ts';
import { AuditFinding, TestExecutionRecord, UWSAE_DIMENSION_WEIGHTS } from '../audit-engine/types.ts';

test('UWSAE multi-stack adapter detects and audits an isolated Python + FastAPI fixture repository cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwsae-py-fixture-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'requirements.txt'), 'fastapi==0.115.0\npytest==8.0.0\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'Dockerfile'), 'FROM python:3.11-slim\nCMD ["uvicorn", "app:app"]\n', 'utf8');
    fs.writeFileSync(
      path.join(tmpDir, 'app.py'),
      [
        'from fastapi import FastAPI',
        'app = FastAPI()',
        '',
        '@app.get("/health")',
        'def health():',
        '    return {"ok": True}',
      ].join('\n'),
      'utf8'
    );

    const repo = scanRepository(tmpDir);
    assert.ok(repo.technologyStack.primaryLanguages.includes('Python'));
    assert.ok(repo.technologyStack.backendFrameworks.includes('FastAPI'));
    assert.ok(repo.technologyStack.detectedAdapters.includes('python-adapter'));
    assert.equal(repo.routes.length, 1);
    assert.equal(repo.routes[0].path, '/health');

    const report = await uwsaeRunner.executeAudit(
      {
        targetPath: tmpDir,
        environment: 'local',
        modules: ['code_quality', 'security', 'deployment_readiness'],
      },
      { persistHistory: false, skipNpmAudit: true }
    );

    assert.equal(report.tests.some((t) => t.testId === 'SA-PY-01' && t.status === 'PASS'), true);
    assert.equal(report.dimensions.filter((d) => d.status === 'NOT_TESTED').length, 5);
    assert.equal(report.reportSections.length, 18);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('UWSAE scoring overrides Production Readiness to BLOCKED when unresolved CRITICAL finding exists even if weighted score is high', () => {
  const sampleTests: TestExecutionRecord[] = UWSAE_DIMENSION_WEIGHTS.map((w, idx) => ({
    testId: `T-${idx}`,
    dimension: w.id,
    category: 'Synthetic Check',
    scenario: 'Verify module baseline',
    input: 'fixture',
    expectedResult: 'pass',
    actualResult: 'pass',
    status: 'PASS',
    evidence: 'fixture pass',
    timestamp: Date.now(),
    durationMs: 10,
  }));

  const criticalFinding: AuditFinding = {
    findingId: 'SEC-CRIT-TEST',
    module: 'auth.ts',
    dimension: 'security',
    severity: 'CRITICAL',
    cvssScore: 9.8,
    likelihood: 5,
    impact: 5,
    riskScore: 25,
    riskCategory: 'CRITICAL',
    riskRationale: 'Critical auth bypass',
    title: 'Critical auth bypass',
    description: 'Auth bypass',
    symptom: 'Bypass',
    rootCause: 'Missing verify',
    affectedFile: 'auth.ts',
    lineNumber: 1,
    reproductionSteps: ['Call endpoint'],
    businessImpact: 'Full compromise',
    technicalImpact: 'Auth bypass',
    evidence: [{ type: 'security_scan', summary: 'Found' }],
    remediationStatus: 'UNRESOLVED',
    recommendation: {
      priority: 'CRITICAL_FIX',
      problemStatement: 'Auth bypass',
      rootCause: 'Missing check',
      proposedSolution: 'Add verify',
      affectedFiles: ['auth.ts'],
      implementationApproach: 'Verify JWT',
      expectedOutcome: '401 unauthenticated',
      regressionRisk: 'LOW',
      validationCriteria: 'Retest returns 401',
      estimatedEffort: '1h',
    },
    detectedAt: Date.now(),
  };

  const dims = UWSAE_DIMENSION_WEIGHTS.map((w) =>
    computeDimensionResult({
      dimension: w.id,
      tests: sampleTests,
      findings: [criticalFinding],
      durationMs: 10,
      executed: true,
    })
  );

  const summary = computeOverallAuditSummary(dims, [criticalFinding]);
  assert.equal(summary.productionReadiness, 'BLOCKED');
  assert.equal(summary.criticalBlockersCount, 1);
  assert.ok((summary.overallScore ?? 0) > 85);
});

test('UWSAE self-audit runs on its own audit-engine & app repository and exports valid JSON, CSV, HTML, and PDF', async () => {
  const report = await uwsaeRunner.executeAudit(
    {
      targetPath: path.resolve('.'),
      environment: 'local',
      modules: ['code_quality', 'security', 'deployment_readiness', 'reliability'],
      triggeredBy: 'SELF_AUDIT_TEST',
    },
    {
      persistHistory: false,
      skipSubprocessLint: true,
      skipSubprocessTest: true,
      skipNpmAudit: true,
    }
  );

  assert.equal(report.repository.dependencyAnalysis.brokenImports.length, 0);
  assert.equal(report.repository.dependencyAnalysis.circularDependencies.length, 0);
  assert.equal(report.reportSections.length, 18);
  assert.ok(report.intelligence.length === 8);

  const jsonStr = exportAuditAsJson(report);
  assert.equal(JSON.parse(jsonStr).auditId, report.auditId);

  const csvStr = exportAuditAsCsv(report);
  assert.ok(csvStr.includes('RecordType,ID,Dimension'));

  const htmlStr = exportAuditAsHtml(report);
  assert.ok(htmlStr.includes('Universal Web System Audit Engine'));

  const pdfBuf = exportAuditAsPdfBuffer(report);
  assert.ok(pdfBuf.subarray(0, 8).toString('utf8').startsWith('%PDF-1.4'));
  assert.ok(pdfBuf.toString('utf8').includes('%%EOF'));

  const diff = computeAuditComparison(report, {
    overallScore: (report.overallScore ?? 80) + 5,
    dimensions: report.dimensions,
    findings: report.findings.slice(1),
  });
  assert.ok(diff !== null);
  assert.equal(diff?.scoreDelta, 5);
});
