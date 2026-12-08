import type { AuditReport } from './types.ts';

function escapeCsv(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportAuditAsJson(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}

export function exportAuditAsCsv(report: AuditReport): string {
  const rows: string[] = [];
  rows.push(
    [
      'RecordType',
      'ID',
      'Dimension',
      'Category/Module',
      'Status/Severity',
      'RiskScore',
      'Title/Scenario',
      'AffectedFile',
      'RootCause/ActualResult',
      'Evidence',
    ].join(',')
  );

  for (const f of report.findings) {
    rows.push(
      [
        'FINDING',
        f.findingId,
        f.dimension,
        f.module,
        f.severity,
        f.riskScore,
        f.title,
        f.affectedFile ?? '',
        f.rootCause,
        f.evidence.map((e) => e.summary).join(' | '),
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  for (const t of report.tests) {
    rows.push(
      [
        'TEST',
        t.testId,
        t.dimension,
        t.category,
        t.status,
        '',
        t.scenario,
        '',
        t.actualResult,
        t.evidence,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  return rows.join('\n');
}

export function exportAuditAsHtml(report: AuditReport): string {
  const dimRows = report.dimensions
    .map(
      (d) => `
      <tr>
        <td><strong>${escapeHtml(d.label)}</strong></td>
        <td class="num">${Math.round(d.weight * 100)}%</td>
        <td class="num">${d.score !== null ? `${d.score}/100` : 'N/A'}</td>
        <td>${escapeHtml(d.status)}</td>
        <td class="num">${d.coveragePercent}%</td>
        <td class="num">${d.passedChecks}/${d.failedChecks}/${d.warningChecks}/${d.blockedChecks}</td>
        <td>${escapeHtml(d.summary)}</td>
      </tr>`
    )
    .join('');

  const findingRows = report.findings
    .map(
      (f) => `
      <tr>
        <td><code>${escapeHtml(f.findingId)}</code></td>
        <td>${escapeHtml(f.dimension)}</td>
        <td><strong>${escapeHtml(f.severity)}</strong></td>
        <td class="num">${f.riskScore} (${escapeHtml(f.riskCategory)})</td>
        <td>${escapeHtml(f.title)}</td>
        <td><code>${escapeHtml(f.affectedFile ?? '-')}${f.lineNumber ? `:${f.lineNumber}` : ''}</code></td>
        <td>${escapeHtml(f.rootCause)}</td>
        <td>${escapeHtml(f.recommendation.proposedSolution)}</td>
      </tr>`
    )
    .join('');

  const sectionBlocks = report.reportSections
    .map(
      (s) => `
      <section class="card">
        <h3>${s.number}. ${escapeHtml(s.title)}</h3>
        <p class="summary">${escapeHtml(s.summary)}</p>
        <ul>${s.details.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>
      </section>`
    )
    .join('');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>UWSAE Audit Report — ${escapeHtml(report.auditId)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0B1120; color: #E2E8F0; margin: 0; padding: 32px; line-height: 1.5; }
    .container { max-width: 1120px; margin: 0 auto; }
    h1, h2, h3 { color: #F8FAFC; margin-top: 0; }
    .meta { color: #94A3B8; font-size: 13px; margin-bottom: 24px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-bottom: 24px; }
    .kpi { background: #111827; border: 1px solid #1E293B; border-radius: 10px; padding: 14px; }
    .kpi .label { font-size: 11px; color: #94A3B8; text-transform: uppercase; letter-spacing: 0.05em; }
    .kpi .val { font-size: 24px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .card { background: #111827; border: 1px solid #1E293B; border-radius: 10px; padding: 18px; margin-bottom: 16px; }
    .summary { color: #CBD5E1; font-weight: 600; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
    th, td { border-bottom: 1px solid #1E293B; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { color: #94A3B8; font-size: 11px; text-transform: uppercase; }
    .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
    code { background: #0F172A; padding: 2px 6px; border-radius: 4px; font-size: 12px; color: #38BDF8; }
    @media print { body { background: #fff; color: #0F172A; } .card, .kpi { background: #fff; border-color: #CBD5E1; } h1,h2,h3 { color: #0F172A; } }
  </style>
</head>
<body>
  <div class="container">
    <h1>Universal Web System Audit Engine (UWSAE) — Technical Report</h1>
    <div class="meta">Audit ID: ${escapeHtml(report.auditId)} · Generated: ${new Date(report.createdAt).toISOString()} · Environment: ${escapeHtml(report.config.environment)} · Target: ${escapeHtml(report.config.targetPath)}</div>
    <div class="grid">
      <div class="kpi"><div class="label">Overall Score</div><div class="val">${report.overallScore ?? 'N/A'}/100</div></div>
      <div class="kpi"><div class="label">Classification</div><div class="val">${escapeHtml(report.classification)}</div></div>
      <div class="kpi"><div class="label">Coverage</div><div class="val">${report.coveragePercent}%</div></div>
      <div class="kpi"><div class="label">Production Readiness</div><div class="val">${escapeHtml(report.productionReadiness)}</div></div>
      <div class="kpi"><div class="label">Passed / Failed</div><div class="val">${report.counts.passed} / ${report.counts.failed}</div></div>
      <div class="kpi"><div class="label">Critical Findings</div><div class="val">${report.counts.criticalFindings}</div></div>
    </div>
    <div class="card">
      <h2>Dimension Breakdown</h2>
      <table>
        <thead><tr><th>Dimension</th><th>Weight</th><th>Score</th><th>Status</th><th>Coverage</th><th>P/F/W/B</th><th>Summary</th></tr></thead>
        <tbody>${dimRows}</tbody>
      </table>
    </div>
    <div class="card">
      <h2>Findings & Risk Matrix (${report.findings.length})</h2>
      ${
        report.findings.length === 0
          ? '<p>No findings detected.</p>'
          : `<table><thead><tr><th>ID</th><th>Dimension</th><th>Severity</th><th>Risk</th><th>Title</th><th>File</th><th>Root Cause</th><th>Remediation</th></tr></thead><tbody>${findingRows}</tbody></table>`
      }
    </div>
    <h2>18-Section Technical Assessment</h2>
    ${sectionBlocks}
  </div>
</body>
</html>`;
}

function sanitizePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLines(text: string, maxChars = 88): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur ? `${cur} ${w}` : w).length > maxChars) {
      if (cur) lines.push(cur);
      cur = w.slice(0, maxChars);
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length > 0 ? lines : [''];
}

export function exportAuditAsPdfBuffer(report: AuditReport): Buffer {
  const allLines: { text: string; bold?: boolean }[] = [];
  const push = (text: string, bold = false) => {
    for (const l of wrapLines(sanitizePdfText(text), bold ? 76 : 90)) {
      allLines.push({ text: l, bold });
    }
  };

  push(`UNIVERSAL WEB SYSTEM AUDIT ENGINE (UWSAE) - AUDIT REPORT`, true);
  push(`Audit ID: ${report.auditId} | Env: ${report.config.environment} | Date: ${new Date(report.createdAt).toISOString()}`);
  push(`Target: ${report.config.targetPath} ${report.config.targetUrl ? `(${report.config.targetUrl})` : ''}`);
  push(`Score: ${report.overallScore ?? 'N/A'}/100 (${report.classification}) | Coverage: ${report.coveragePercent}% | Readiness: ${report.productionReadiness}`, true);
  push(`Tests: ${report.counts.totalTests} total | PASS=${report.counts.passed} | FAIL=${report.counts.failed} | WARN=${report.counts.warnings} | BLOCKED=${report.counts.blocked}`);
  push('');

  push('DIMENSION SCORES', true);
  for (const d of report.dimensions) {
    push(`- ${d.label} (${Math.round(d.weight * 100)}%): Score=${d.score ?? 'N/A'}/100 [${d.status}] Cov=${d.coveragePercent}% | ${d.summary}`);
  }
  push('');

  push(`VERIFIED FINDINGS (${report.findings.length})`, true);
  if (report.findings.length === 0) {
    push('No unresolved issues detected.');
  } else {
    for (const f of report.findings) {
      push(`[${f.severity} | Risk=${f.riskScore}] ${f.findingId}: ${f.title}`, true);
      push(`  File: ${f.affectedFile ?? f.module}${f.lineNumber ? `:${f.lineNumber}` : ''}`);
      push(`  Root Cause: ${f.rootCause}`);
      push(`  Remediation: ${f.recommendation.proposedSolution}`);
    }
  }
  push('');

  push('18-SECTION TECHNICAL SUMMARY', true);
  for (const sec of report.reportSections) {
    push(`${sec.number}. ${sec.title}`, true);
    push(`  ${sec.summary}`);
    for (const d of sec.details.slice(0, 4)) {
      push(`  * ${d}`);
    }
  }

  // Paginate lines (48 lines per US Letter page)
  const linesPerPage = 48;
  const pages: typeof allLines[] = [];
  for (let i = 0; i < allLines.length; i += linesPerPage) {
    pages.push(allLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([{ text: 'UWSAE Empty Report', bold: true }]);

  // Build valid PDF 1.4 object table
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font Regular, 4: Font Bold
  const pageObjNums: number[] = [];
  const contentObjNums: number[] = [];
  let nextObjNum = 5;

  for (let p = 0; p < pages.length; p++) {
    pageObjNums.push(nextObjNum++);
    contentObjNums.push(nextObjNum++);
  }

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`;
  objects[3] = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;
  objects[4] = `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`;

  for (let p = 0; p < pages.length; p++) {
    const pageNum = pageObjNums[p];
    const contentNum = contentObjNums[p];
    const ops: string[] = ['BT'];
    let y = 745;
    for (const line of pages[p]) {
      const fontRef = line.bold ? '/F2 10 Tf' : '/F1 9 Tf';
      ops.push(`${fontRef} 1 0 0 1 42 ${y} Tm (${line.text}) Tj`);
      y -= 14;
    }
    ops.push(`ET`);
    const streamData = ops.join('\n');
    objects[pageNum] = `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`;
    objects[contentNum] = `${contentNum} 0 obj\n<< /Length ${Buffer.byteLength(streamData, 'utf8')} >>\nstream\n${streamData}\nendstream\nendobj\n`;
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = Buffer.byteLength(pdf, 'utf8');
    pdf += objects[i];
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}
