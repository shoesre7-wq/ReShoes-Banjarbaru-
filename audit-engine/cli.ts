import fs from 'node:fs';
import path from 'node:path';
import { uwsaeRunner } from './auditRunner.ts';
import { exportAuditAsCsv, exportAuditAsHtml, exportAuditAsJson, exportAuditAsPdfBuffer } from './reportExporter.ts';
import type { AuditEnvironment } from './types.ts';

function parseArg(flag: string, fallback?: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

async function main() {
  const targetPath = path.resolve(parseArg('--target', '.')!);
  const targetUrl = parseArg('--url');
  const env = (parseArg('--env', 'local') as AuditEnvironment) ?? 'local';
  const outDir = parseArg('--out');

  const report = await uwsaeRunner.executeAudit(
    {
      targetPath,
      targetUrl,
      environment: env,
      captureScreenshots: Boolean(targetUrl),
      triggeredBy: 'CLI',
    },
    { persistHistory: true }
  );

  console.log(`\n=== UWSAE AUDIT REPORT (${report.auditId}) ===`);
  console.log(`Target: ${report.config.targetPath} (${report.config.environment})`);
  console.log(`Overall Score: ${report.overallScore ?? 'N/A'}/100 (${report.classification})`);
  console.log(`Coverage: ${report.coveragePercent}% | Readiness: ${report.productionReadiness}`);
  console.log(
    `Tests: ${report.counts.totalTests} (PASS=${report.counts.passed}, FAIL=${report.counts.failed}, WARN=${report.counts.warnings}, BLOCKED=${report.counts.blocked})`
  );
  console.log(`Findings: ${report.counts.totalFindings} (Critical=${report.counts.criticalFindings}, High=${report.counts.highFindings})`);
  for (const d of report.dimensions) {
    console.log(`  - ${d.label}: ${d.score ?? 'N/A'}/100 [${d.status}] cov=${d.coveragePercent}%`);
  }

  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `${report.auditId}.json`), exportAuditAsJson(report), 'utf8');
    fs.writeFileSync(path.join(outDir, `${report.auditId}.csv`), exportAuditAsCsv(report), 'utf8');
    fs.writeFileSync(path.join(outDir, `${report.auditId}.html`), exportAuditAsHtml(report), 'utf8');
    fs.writeFileSync(path.join(outDir, `${report.auditId}.pdf`), exportAuditAsPdfBuffer(report));
    console.log(`Exported reports to ${outDir}`);
  }
}

main().catch((err) => {
  console.error('UWSAE CLI failed:', err);
  process.exit(1);
});
