import {
  type AuditClassification,
  type AuditDimensionId,
  type AuditExecutionStatus,
  type AuditFinding,
  type DimensionAuditResult,
  type ProductionReadinessStatus,
  type TestExecutionRecord,
  UWSAE_DIMENSION_WEIGHTS,
} from './types.ts';

export function classifyScore(score: number | null): AuditClassification {
  if (score === null) return 'Not Tested';
  if (score >= 95) return 'Excellent';
  if (score >= 85) return 'Very Good';
  if (score >= 75) return 'Good';
  if (score >= 60) return 'Needs Improvement';
  if (score >= 40) return 'Poor';
  return 'Critical Condition';
}

export function computeDimensionResult(params: {
  dimension: AuditDimensionId;
  tests: TestExecutionRecord[];
  findings: AuditFinding[];
  durationMs: number;
  executed: boolean;
}): DimensionAuditResult {
  const meta = UWSAE_DIMENSION_WEIGHTS.find((w) => w.id === params.dimension)!;
  const dimTests = params.tests.filter((t) => t.dimension === params.dimension);
  const dimFindings = params.findings.filter((f) => f.dimension === params.dimension);

  const passedChecks = dimTests.filter((t) => t.status === 'PASS').length;
  const failedChecks = dimTests.filter((t) => t.status === 'FAIL').length;
  const warningChecks = dimTests.filter((t) => t.status === 'WARNING').length;
  const blockedChecks = dimTests.filter((t) => t.status === 'BLOCKED').length;
  const notTestedChecks = dimTests.filter((t) => t.status === 'NOT_TESTED').length;
  const applicableTests = dimTests.filter((t) => t.status !== 'NOT_APPLICABLE');

  if (!params.executed || applicableTests.length === 0) {
    return {
      dimension: params.dimension,
      label: meta.label,
      weight: meta.weight,
      status: 'NOT_TESTED',
      score: null,
      coveragePercent: 0,
      confidencePercent: 0,
      passedChecks,
      failedChecks,
      warningChecks,
      blockedChecks,
      notTestedChecks,
      findingsCount: dimFindings.length,
      durationMs: params.durationMs,
      lastExecutedAt: Date.now(),
      summary: 'Dimensi belum dijalankan pada audit ini.',
    };
  }

  const executedTests = applicableTests.filter((t) => t.status !== 'NOT_TESTED' && t.status !== 'BLOCKED');
  const coveragePercent = Math.round((executedTests.length / applicableTests.length) * 100);

  if (executedTests.length === 0) {
    return {
      dimension: params.dimension,
      label: meta.label,
      weight: meta.weight,
      status: 'BLOCKED',
      score: null,
      coveragePercent: 0,
      confidencePercent: 0,
      passedChecks,
      failedChecks,
      warningChecks,
      blockedChecks,
      notTestedChecks,
      findingsCount: dimFindings.length,
      durationMs: params.durationMs,
      lastExecutedAt: Date.now(),
      summary: `Semua ${applicableTests.length} pemeriksaan terblokir (dependensi/akses tidak tersedia).`,
    };
  }

  // Score calculation: start at 100, penalize failed tests, warnings, and findings severity
  const passRatio = (passedChecks + warningChecks * 0.72) / executedTests.length;
  let rawScore = Math.round(passRatio * 100);

  for (const f of dimFindings) {
    if (f.remediationStatus === 'RESOLVED') continue;
    if (f.severity === 'CRITICAL') rawScore -= 28;
    else if (f.severity === 'HIGH') rawScore -= 14;
    else if (f.severity === 'MEDIUM') rawScore -= 6;
    else rawScore -= 2;
  }

  const score = Math.max(0, Math.min(100, rawScore));
  const confidencePercent = Math.max(15, Math.min(100, coveragePercent));

  const status: AuditExecutionStatus =
    failedChecks > 0 || dimFindings.some((f) => f.severity === 'CRITICAL' && f.remediationStatus === 'UNRESOLVED')
      ? 'FAIL'
      : warningChecks > 0 || dimFindings.some((f) => f.remediationStatus === 'UNRESOLVED')
        ? 'WARNING'
        : 'PASS';

  return {
    dimension: params.dimension,
    label: meta.label,
    weight: meta.weight,
    status,
    score,
    coveragePercent,
    confidencePercent,
    passedChecks,
    failedChecks,
    warningChecks,
    blockedChecks,
    notTestedChecks,
    findingsCount: dimFindings.length,
    durationMs: params.durationMs,
    lastExecutedAt: Date.now(),
    summary: `${passedChecks}/${executedTests.length} pemeriksaan lulus, ${failedChecks} gagal, ${warningChecks} peringatan, ${blockedChecks} terblokir.`,
  };
}

export function computeOverallAuditSummary(dimensions: DimensionAuditResult[], findings: AuditFinding[]): {
  overallScore: number | null;
  classification: AuditClassification;
  coveragePercent: number;
  confidencePercent: number;
  productionReadiness: ProductionReadinessStatus;
  productionReadinessReason: string;
  criticalBlockersCount: number;
} {
  const scoredDims = dimensions.filter((d) => d.score !== null);
  const totalWeightExecuted = scoredDims.reduce((acc, d) => acc + d.weight, 0);

  const overallScore =
    scoredDims.length > 0 && totalWeightExecuted > 0
      ? Math.round(scoredDims.reduce((acc, d) => acc + (d.score ?? 0) * (d.weight / totalWeightExecuted), 0) * 10) / 10
      : null;

  const coveragePercent = Math.round(dimensions.reduce((acc, d) => acc + d.coveragePercent * d.weight, 0));
  const confidencePercent = Math.round(dimensions.reduce((acc, d) => acc + d.confidencePercent * d.weight, 0));

  const unresolvedCritical = findings.filter(
    (f) => f.remediationStatus === 'UNRESOLVED' && (f.severity === 'CRITICAL' || f.riskScore >= 20)
  );
  const secDim = dimensions.find((d) => d.dimension === 'security');
  const funcDim = dimensions.find((d) => d.dimension === 'functional_integrity');

  let productionReadiness: ProductionReadinessStatus = 'READY';
  let productionReadinessReason = 'Seluruh dimensi inti terverifikasi tanpa temuan kritikal.';

  if (scoredDims.length < 4 || coveragePercent < 50) {
    productionReadiness = 'NOT_VERIFIED';
    productionReadinessReason = `Cakupan audit baru ${coveragePercent}% (${scoredDims.length}/8 dimensi teruji); belum memadai untuk klaim siap produksi.`;
  } else if (unresolvedCritical.length > 0) {
    productionReadiness = 'BLOCKED';
    productionReadinessReason = `Terdapat ${unresolvedCritical.length} temuan KRITIKAL yang wajib diselesaikan sebelum deployment produksi.`;
  } else if ((secDim?.score ?? 100) < 50 || (funcDim?.score ?? 100) < 60) {
    productionReadiness = 'BLOCKED';
    productionReadinessReason = `Skor dimensi kritikal di bawah ambang minimum (Security: ${secDim?.score ?? 'N/A'}, Functional: ${funcDim?.score ?? 'N/A'}).`;
  } else if ((overallScore ?? 0) < 85 || dimensions.some((d) => d.status === 'FAIL')) {
    productionReadiness = 'CONDITIONAL';
    productionReadinessReason = 'Aplikasi berjalan baik namun memiliki temuan prioritas tinggi/menengah atau uji terblokir yang disarankan dibereskan.';
  }

  return {
    overallScore,
    classification: classifyScore(overallScore),
    coveragePercent,
    confidencePercent,
    productionReadiness,
    productionReadinessReason,
    criticalBlockersCount: unresolvedCritical.length,
  };
}
