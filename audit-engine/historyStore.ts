import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AuditComparisonDiff,
  AuditHistorySummary,
  AuditReport,
} from './types.ts';

function getDataDir(rootDir: string): string {
  const dir = path.join(path.resolve(rootDir), 'audit-engine', 'data');
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.accessSync(dir, fs.constants.W_OK);
    return dir;
  } catch {
    const fallbackDir = path.join(os.tmpdir(), 'reshoes_audit_data');
    if (!fs.existsSync(fallbackDir)) {
      fs.mkdirSync(fallbackDir, { recursive: true });
    }
    return fallbackDir;
  }
}

function getHistoryIndexPath(rootDir: string): string {
  return path.join(getDataDir(rootDir), 'history-index.json');
}

function getReportFilePath(rootDir: string, auditId: string): string {
  const safeId = auditId.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(getDataDir(rootDir), `report-${safeId}.json`);
}

export function listAuditHistory(rootDir: string): AuditHistorySummary[] {
  const indexPath = getHistoryIndexPath(rootDir);
  if (!fs.existsSync(indexPath)) return [];
  try {
    const raw = fs.readFileSync(indexPath, 'utf8');
    const parsed = JSON.parse(raw) as AuditHistorySummary[];
    return Array.isArray(parsed) ? parsed.sort((a, b) => b.createdAt - a.createdAt) : [];
  } catch {
    return [];
  }
}

export function loadAuditReport(rootDir: string, auditId: string): AuditReport | null {
  const filePath = getReportFilePath(rootDir, auditId);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as AuditReport;
  } catch {
    return null;
  }
}

export function saveAuditReport(rootDir: string, report: AuditReport): void {
  fs.writeFileSync(getReportFilePath(rootDir, report.auditId), JSON.stringify(report, null, 2), 'utf8');

  const summary: AuditHistorySummary = {
    auditId: report.auditId,
    createdAt: report.createdAt,
    durationMs: report.durationMs,
    environment: report.config.environment,
    targetPath: report.config.targetPath,
    targetUrl: report.config.targetUrl,
    overallScore: report.overallScore,
    classification: report.classification,
    coveragePercent: report.coveragePercent,
    productionReadiness: report.productionReadiness,
    criticalFindings: report.counts.criticalFindings,
    totalFindings: report.counts.totalFindings,
    passedTests: report.counts.passed,
    failedTests: report.counts.failed,
  };

  const existing = listAuditHistory(rootDir).filter((item) => item.auditId !== report.auditId);
  const next = [summary, ...existing].slice(0, 40);
  fs.writeFileSync(getHistoryIndexPath(rootDir), JSON.stringify(next, null, 2), 'utf8');
}

export function computeAuditComparison(
  previous: AuditReport | null,
  current: Pick<AuditReport, 'overallScore' | 'dimensions' | 'findings'>
): AuditComparisonDiff | null {
  if (!previous) return null;

  const dimensionDeltas = current.dimensions.map((cur) => {
    const prev = previous.dimensions.find((d) => d.dimension === cur.dimension);
    const delta =
      cur.score !== null && prev && prev.score !== null
        ? Math.round((cur.score - prev.score) * 10) / 10
        : null;
    return {
      dimension: cur.dimension,
      label: cur.label,
      previousScore: prev?.score ?? null,
      currentScore: cur.score,
      delta,
    };
  });

  const prevTitles = new Set(previous.findings.map((f) => f.title));
  const curTitles = new Set(current.findings.map((f) => f.title));

  const newFindingTitles = [...curTitles].filter((t) => !prevTitles.has(t));
  const resolvedFindingTitles = [...prevTitles].filter((t) => !curTitles.has(t));

  const prevResolved = new Set(
    previous.findings.filter((f) => f.remediationStatus === 'RESOLVED').map((f) => f.title)
  );
  const regressionFindingTitles = current.findings
    .filter((f) => f.remediationStatus === 'UNRESOLVED' && prevResolved.has(f.title))
    .map((f) => f.title);

  const scoreDelta =
    current.overallScore !== null && previous.overallScore !== null
      ? Math.round((current.overallScore - previous.overallScore) * 10) / 10
      : null;

  return {
    previousAuditId: previous.auditId,
    previousTimestamp: previous.createdAt,
    previousOverallScore: previous.overallScore,
    currentOverallScore: current.overallScore,
    scoreDelta,
    dimensionDeltas,
    newFindingTitles,
    resolvedFindingTitles,
    regressionFindingTitles,
  };
}
