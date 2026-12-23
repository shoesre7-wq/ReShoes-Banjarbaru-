import type { Order, QcInspection, Shoe, TechnicianEarning, WorkAssignment } from '../types/models.ts';
import { formatDate, formatDateTime, formatPeriodMonthLabel, formatRupiah } from './formatters.ts';

export interface ExportColumn<T = Record<string, unknown>> {
  header: string;
  key: keyof T | string;
  width?: number;
  align?: 'left' | 'right' | 'center';
  format?: (val: unknown, row: T) => string;
}

export interface ExportSummaryItem {
  label: string;
  value: string;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, 1500);
}

function escapeCsvCell(raw: string): string {
  const safe = raw.replace(/\r?\n/g, ' ');
  if (/[",;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveCellString<T extends Record<string, unknown>>(row: T, col: ExportColumn<T>): string {
  const raw = row[col.key as keyof T];
  if (col.format) return col.format(raw, row);
  if (raw === null || raw === undefined) return '-';
  return String(raw);
}

export function exportCsvFile<T extends Record<string, unknown>>(params: {
  fileName: string;
  columns: ExportColumn<T>[];
  rows: T[];
}): void {
  const { fileName, columns, rows } = params;
  const headerLine = columns.map((c) => escapeCsvCell(c.header)).join(',');
  const bodyLines = rows.map((row) =>
    columns.map((col) => escapeCsvCell(resolveCellString(row, col))).join(','),
  );
  const csvContent = `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, fileName.endsWith('.csv') ? fileName : `${fileName}.csv`);
}

export interface ExcelSheetSpec<T extends Record<string, unknown> = Record<string, unknown>> {
  sheetName: string;
  title: string;
  subtitle?: string;
  summary?: ExportSummaryItem[];
  columns: ExportColumn<T>[];
  rows: T[];
}

export function exportExcelWorkbook(params: {
  fileName: string;
  sheets: ExcelSheetSpec[];
}): void {
  const { fileName, sheets } = params;
  const worksheetsXml = sheets
    .map((sheet) => {
      const safeName = escapeXml(sheet.sheetName.slice(0, 31).replace(/[\\/*?:[\]]/g, '_'));
      const colWidths = sheet.columns
        .map((c) => `<Column ss:AutoFitWidth="1" ss:Width="${Math.max(85, Math.min(260, (c.width || 18) * 7))}"/>`)
        .join('');

      const summaryRows = (sheet.summary || [])
        .map(
          (item) =>
            `<Row><Cell ss:StyleID="sLabel"><Data ss:Type="String">${escapeXml(item.label)}</Data></Cell><Cell ss:StyleID="sVal"><Data ss:Type="String">${escapeXml(item.value)}</Data></Cell></Row>`,
        )
        .join('');

      const headerRow = `<Row>${sheet.columns
        .map((c) => `<Cell ss:StyleID="sHeader"><Data ss:Type="String">${escapeXml(c.header)}</Data></Cell>`)
        .join('')}</Row>`;

      const dataRows = sheet.rows
        .map((row) => {
          const cells = sheet.columns
            .map((col) => {
              const rawVal = row[col.key as keyof typeof row];
              const strVal = resolveCellString(row, col);
              if (typeof rawVal === 'number' && !col.format && Number.isFinite(rawVal)) {
                return `<Cell ss:StyleID="sNum"><Data ss:Type="Number">${rawVal}</Data></Cell>`;
              }
              return `<Cell ss:StyleID="sCell"><Data ss:Type="String">${escapeXml(strVal)}</Data></Cell>`;
            })
            .join('');
          return `<Row>${cells}</Row>`;
        })
        .join('');

      return `
  <Worksheet ss:Name="${safeName}">
    <Table>
      ${colWidths}
      <Row><Cell ss:StyleID="sTitle"><Data ss:Type="String">${escapeXml(sheet.title)}</Data></Cell></Row>
      ${sheet.subtitle ? `<Row><Cell ss:StyleID="sSubtitle"><Data ss:Type="String">${escapeXml(sheet.subtitle)}</Data></Cell></Row>` : ''}
      ${summaryRows}
      <Row></Row>
      ${headerRow}
      ${dataRows}
    </Table>
  </Worksheet>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="sTitle"><Font ss:Bold="1" ss:Size="13" ss:Color="#1C1917"/></Style>
    <Style ss:ID="sSubtitle"><Font ss:Italic="1" ss:Size="9" ss:Color="#57534E"/></Style>
    <Style ss:ID="sLabel"><Font ss:Bold="1" ss:Size="10" ss:Color="#44403C"/></Style>
    <Style ss:ID="sVal"><Font ss:Bold="1" ss:Size="10" ss:Color="#0F172A"/></Style>
    <Style ss:ID="sHeader"><Font ss:Bold="1" ss:Size="10" ss:Color="#FFFFFF"/><Interior ss:Color="#1C1917" ss:Pattern="Solid"/></Style>
    <Style ss:ID="sCell"><Font ss:Size="10"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E7E5E4"/></Borders></Style>
    <Style ss:ID="sNum"><Font ss:Size="10"/><Alignment ss:Horizontal="Right"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E7E5E4"/></Borders></Style>
  </Styles>
  ${worksheetsXml}
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerBlobDownload(blob, fileName.endsWith('.xls') ? fileName : `${fileName}.xls`);
}

function toPdfSafeAscii(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, (ch) => {
      if (ch === '–' || ch === '—') return '-';
      if (ch === '•' || ch === '·') return '*';
      return ' ';
    })
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function truncateChars(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 2))}..`;
}

function wrapTextLines(text: string, maxCharsPerLine: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return ['-'];
  if (clean.length <= maxCharsPerLine) return [clean];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      if (word.length <= maxCharsPerLine) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxCharsPerLine) {
          lines.push(word.slice(i, i + maxCharsPerLine));
        }
      }
      continue;
    }
    if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (word.length <= maxCharsPerLine) {
        current = word;
      } else {
        current = '';
        for (let i = 0; i < word.length; i += maxCharsPerLine) {
          const chunk = word.slice(i, i + maxCharsPerLine);
          if (chunk.length === maxCharsPerLine) lines.push(chunk);
          else current = chunk;
        }
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['-'];
}

function assemblePdf14Bytes(pageStreams: string[], pageWidth: number, pageHeight: number): Uint8Array {
  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const f1Obj = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const f2Obj = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pagesKids: number[] = [];
  const pagesPlaceholderIdx = addObj(''); // index 3

  for (const streamText of pageStreams) {
    const contentObj = addObj(`<< /Length ${streamText.length} >>\nstream\n${streamText}\nendstream`);
    const pageObj = addObj(
      `<< /Type /Page /Parent ${pagesPlaceholderIdx} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${f1Obj} 0 R /F2 ${f2Obj} 0 R >> >> /Contents ${contentObj} 0 R >>`,
    );
    pagesKids.push(pageObj);
  }

  objects[pagesPlaceholderIdx - 1] = `<< /Type /Pages /Kids [${pagesKids.map((id) => `${id} 0 R`).join(' ')}] /Count ${pagesKids.length} >>`;
  const catalogObj = addObj(`<< /Type /Catalog /Pages ${pagesPlaceholderIdx} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objects.forEach((body, idx) => {
    offsets.push(pdf.length);
    pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogObj} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

/**
 * Pure TypeScript standalone PDF 1.4 multi-page table generator.
 * Works safely in sandboxed iframes without window.open or external libraries.
 */
export function buildPdfDocumentBytes<T extends Record<string, unknown>>(params: {
  title: string;
  subtitle?: string;
  generatedBy?: string;
  summary?: ExportSummaryItem[];
  columns: ExportColumn<T>[];
  rows: T[];
  landscape?: boolean;
}): Uint8Array {
  const { title, subtitle, generatedBy, summary = [], columns, rows, landscape = true } = params;
  const pageWidth = landscape ? 842 : 595;
  const pageHeight = landscape ? 595 : 842;
  const marginX = 36;
  const usableWidth = pageWidth - marginX * 2;
  const totalWeight = columns.reduce((s, c) => s + (c.width || 16), 0) || 1;
  const colWidthsPt = columns.map((c) => ((c.width || 16) / totalWeight) * usableWidth);

  const pageStreams: string[] = [];
  let commands: string[] = [];
  let cursorY = pageHeight - 40;

  const drawText = (x: number, y: number, text: string, size = 9, bold = false, rgb = '0.11 0.10 0.09') => {
    const font = bold ? '/F2' : '/F1';
    commands.push(`BT ${font} ${size} Tf ${rgb} rg ${x.toFixed(1)} ${y.toFixed(1)} Td (${toPdfSafeAscii(text)}) Tj ET`);
  };

  const drawRect = (x: number, y: number, w: number, h: number, fillRgb: string) => {
    commands.push(`q ${fillRgb} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f Q`);
  };

  const drawLine = (x1: number, y1: number, x2: number, y2: number, rgb = '0.88 0.87 0.85') => {
    commands.push(`q 0.6 w ${rgb} RG ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S Q`);
  };

  const startHeader = (isFirstPage: boolean) => {
    cursorY = pageHeight - 38;
    drawRect(marginX, cursorY - 6, usableWidth, 24, '0.11 0.10 0.09');
    drawText(marginX + 10, cursorY + 2, `RESHOES ENTERPRISE REPORT - ${title}`, 11, true, '0.98 0.96 0.92');
    cursorY -= 20;
    const metaLine = [
      subtitle || 'Laporan Operasional & Keuangan Resmi',
      generatedBy ? `Dicetak oleh: ${generatedBy}` : '',
      `Waktu: ${new Date().toLocaleString('id-ID')}`,
    ]
      .filter(Boolean)
      .join(' | ');
    drawText(marginX, cursorY, metaLine, 8, false, '0.35 0.33 0.31');
    cursorY -= 16;

    if (isFirstPage && summary.length > 0) {
      const boxWidth = usableWidth / Math.min(4, summary.length);
      const chunks = summary.slice(0, 8);
      for (let idx = 0; idx < chunks.length; idx += 4) {
        const slice = chunks.slice(idx, idx + 4);
        slice.forEach((item, i) => {
          const bx = marginX + i * boxWidth;
          drawRect(bx + 2, cursorY - 24, boxWidth - 6, 28, '0.96 0.95 0.93');
          drawText(bx + 8, cursorY - 6, truncateChars(item.label, 28), 7, false, '0.45 0.42 0.39');
          drawText(bx + 8, cursorY - 18, truncateChars(item.value, 28), 9, true, '0.11 0.10 0.09');
        });
        cursorY -= 34;
      }
      cursorY -= 4;
    }

    // Table header
    drawRect(marginX, cursorY - 14, usableWidth, 18, '0.90 0.88 0.85');
    let cx = marginX + 4;
    columns.forEach((col, i) => {
      const maxChars = Math.max(4, Math.floor(colWidthsPt[i] / 5.2));
      drawText(cx, cursorY - 9, truncateChars(col.header, maxChars), 8, true, '0.11 0.10 0.09');
      cx += colWidthsPt[i];
    });
    cursorY -= 18;
  };

  startHeader(true);

  if (rows.length === 0) {
    drawText(marginX + 6, cursorY - 14, 'Tidak ada data pada periode yang dipilih.', 9, false, '0.45 0.42 0.39');
  } else {
    rows.forEach((row, rowIdx) => {
      if (cursorY < 46) {
        drawText(marginX, 22, `ReShoes Official Document - Halaman ${pageStreams.length + 1}`, 7.5, false, '0.5 0.5 0.5');
        pageStreams.push(commands.join('\n'));
        commands = [];
        startHeader(false);
      }
      if (rowIdx % 2 === 1) {
        drawRect(marginX, cursorY - 13, usableWidth, 15, '0.98 0.98 0.97');
      }
      let cx = marginX + 4;
      columns.forEach((col, i) => {
        const val = resolveCellString(row, col);
        const maxChars = Math.max(4, Math.floor(colWidthsPt[i] / 4.9));
        drawText(cx, cursorY - 9, truncateChars(val, maxChars), 7.8, false, '0.15 0.14 0.13');
        cx += colWidthsPt[i];
      });
      drawLine(marginX, cursorY - 13, marginX + usableWidth, cursorY - 13);
      cursorY -= 15;
    });
  }

  drawText(
    marginX,
    22,
    `ReShoes Official Document - Halaman ${pageStreams.length + 1} (${rows.length} baris)`,
    7.5,
    false,
    '0.5 0.5 0.5',
  );
  pageStreams.push(commands.join('\n'));

  return assemblePdf14Bytes(pageStreams, pageWidth, pageHeight);
}

export function exportPdfReport<T extends Record<string, unknown>>(params: {
  fileName: string;
  title: string;
  subtitle?: string;
  generatedBy?: string;
  summary?: ExportSummaryItem[];
  columns: ExportColumn<T>[];
  rows: T[];
  landscape?: boolean;
}): void {
  const bytes = buildPdfDocumentBytes(params);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const name = params.fileName.endsWith('.pdf') ? params.fileName : `${params.fileName}.pdf`;
  triggerBlobDownload(blob, name);
}

// ============================================================================
// MONTHLY PER-SHOE & PER-STAGE TECHNICIAN PRODUCTION REPORT + PDF/EXCEL EXPORT
// ============================================================================

export interface ShoeStageProductionItem {
  stageOrder: number;
  stageNumber: number;
  stageName: string;
  requiredSkill: string;
  technicianName: string;
  hasTechnician: boolean;
  wageRp: number;
  wageLabel: string;
  wageApproved: boolean;
  wageStatusLabel: string;
  statusCode: string;
  statusLabel: string;
  activityMillis: number | null;
  activityLabel: string;
  qcInspectorName: string | null;
  qcNote: string;
  reworkCount: number;
}

export interface MonthlyShoeProductionItem {
  shoeId: string;
  shoeCode: string;
  queueCode: string;
  orderNumber: string;
  customerLabel: string;
  shoeDisplay: string;
  serviceName: string;
  shoeStatus: string;
  shoeStatusLabel: string;
  createdAt: number;
  createdAtLabel: string;
  techniciansInvolved: string[];
  techniciansSummary: string;
  completedStages: number;
  totalStages: number;
  totalWageRp: number;
  approvedWageRp: number;
  pendingWageRp: number;
  stages: ShoeStageProductionItem[];
}

export interface MonthlyShoeProductionReport {
  monthKey: string;
  monthLabel: string;
  orderNumberFilter?: string;
  scopeTitle: string;
  shoes: MonthlyShoeProductionItem[];
  totalShoes: number;
  completedShoes: number;
  totalOrders: number;
  totalStages: number;
  completedStages: number;
  totalWageRp: number;
  approvedWageRp: number;
  pendingWageRp: number;
  technicianSummary: Array<{
    technicianName: string;
    stagesCount: number;
    shoesCount: number;
    totalWageRp: number;
    approvedWageRp: number;
  }>;
}

function toLocalMonthKey(millis: number): string {
  const d = new Date(millis);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatStageStatusLabel(status: string): string {
  switch (status) {
    case 'APPROVED':
      return 'Selesai (QC Lulus)';
    case 'PENDING_QC':
      return 'Menunggu QC';
    case 'IN_PROGRESS':
      return 'Dikerjakan';
    case 'CLAIMED':
      return 'Diambil Teknisi';
    case 'REWORK':
      return 'Rework / Revisi';
    case 'READY':
      return 'Siap Diambil';
    case 'WAITING':
      return 'Menunggu Antrean';
    case 'LOCKED':
      return 'Belum Terbuka';
    case 'ARCHIVED':
      return 'Diarsipkan';
    default:
      return status || '-';
  }
}

function formatShoeStatusLabel(shoe: Shoe): string {
  if (shoe.queueStatus === 'HOLD') return 'HOLD';
  switch (shoe.status) {
    case 'COMPLETED':
      return 'Siap Diambil';
    case 'ARCHIVED':
      return 'Selesai & Arsip';
    case 'IN_PROGRESS':
      return 'Diproses';
    case 'PENDING_QC':
      return 'Menunggu QC';
    case 'REWORK':
      return 'Rework';
    case 'WAITING':
      return 'Menunggu';
    default:
      return shoe.status || '-';
  }
}

export function buildMonthlyShoeProductionReport(params: {
  monthKey: string;
  orders: Order[];
  shoes: Shoe[];
  assignments: WorkAssignment[];
  qcInspections?: QcInspection[];
  earnings?: TechnicianEarning[];
  orderFilter?: { orderId?: string; orderNumber?: string };
}): MonthlyShoeProductionReport {
  const { monthKey, orders, shoes, assignments, qcInspections = [], earnings = [], orderFilter } = params;
  const orderById = new Map(orders.map((o) => [o.id, o]));
  const assignmentsByShoeId = new Map<string, WorkAssignment[]>();
  for (const asg of assignments) {
    const list = assignmentsByShoeId.get(asg.shoeId);
    if (list) list.push(asg);
    else assignmentsByShoeId.set(asg.shoeId, [asg]);
  }

  const earningByAssignmentId = new Map<string, TechnicianEarning>();
  for (const er of earnings) {
    const existing = earningByAssignmentId.get(er.assignmentId);
    if (!existing || er.createdAt >= existing.createdAt) {
      earningByAssignmentId.set(er.assignmentId, er);
    }
  }

  const latestQcByAssignmentId = new Map<string, QcInspection>();
  for (const qc of qcInspections) {
    const existing = latestQcByAssignmentId.get(qc.assignmentId);
    if (!existing || qc.createdAt >= existing.createdAt) {
      latestQcByAssignmentId.set(qc.assignmentId, qc);
    }
  }

  const items: MonthlyShoeProductionItem[] = [];
  const techStatMap = new Map<
    string,
    { stagesCount: number; shoeIds: Set<string>; totalWageRp: number; approvedWageRp: number }
  >();
  const orderIdsSeen = new Set<string>();

  const hasOrderFilter = Boolean(orderFilter?.orderId || orderFilter?.orderNumber);
  const sortedShoes = [...shoes].sort(
    (a, b) => a.createdAt - b.createdAt || (a.globalQueueSeq ?? 0) - (b.globalQueueSeq ?? 0),
  );

  for (const shoe of sortedShoes) {
    if (hasOrderFilter) {
      const matchId = orderFilter?.orderId && shoe.orderId === orderFilter.orderId;
      const matchNum = orderFilter?.orderNumber && shoe.orderNumber === orderFilter.orderNumber;
      if (!matchId && !matchNum) continue;
    }

    const rawAssignments = [...(assignmentsByShoeId.get(shoe.id) ?? [])].sort(
      (a, b) => a.stageOrder - b.stageOrder,
    );

    if (!hasOrderFilter) {
      const createdInMonth = toLocalMonthKey(shoe.createdAt) === monthKey;
      const workedInMonth = rawAssignments.some((a) =>
        [a.claimedAtMillis, a.startedAtMillis, a.completedAtMillis, a.approvedAtMillis].some(
          (ts) => ts && toLocalMonthKey(ts) === monthKey,
        ),
      );
      if (!createdInMonth && !workedInMonth) continue;
    }

    orderIdsSeen.add(shoe.orderId);
    const parentOrder = orderById.get(shoe.orderId);
    const isPartner = (parentOrder?.entityType ?? shoe.entityType) === 'PARTNER';
    const customerName = isPartner
      ? `Mitra: ${parentOrder?.partnerName || shoe.partnerName || shoe.customerName}`
      : parentOrder?.customerName || shoe.customerName;

    const techSet = new Set<string>();
    const stages: ShoeStageProductionItem[] = rawAssignments.map((a, idx) => {
      const techName = a.technicianName?.trim() || '';
      const hasTech = techName.length > 0;
      const earning = earningByAssignmentId.get(a.id);
      const wageRp = Math.max(0, Math.round((earning ? earning.amountRp : a.wageSnapshotRp) || 0));
      const wageApproved = Boolean(
        earning
          ? (earning.approvalStatus ?? 'APPROVED') === 'APPROVED'
          : a.status === 'APPROVED' || a.status === 'ARCHIVED',
      );
      const wageStatusLabel = earning
        ? earning.paidStatus === 'PAID'
          ? 'Cair'
          : wageApproved
            ? 'Diakui'
            : 'Pending'
        : wageApproved
          ? 'Diakui'
          : 'Estimasi';

      if (hasTech) {
        techSet.add(techName);
        const stat = techStatMap.get(techName) ?? {
          stagesCount: 0,
          shoeIds: new Set<string>(),
          totalWageRp: 0,
          approvedWageRp: 0,
        };
        stat.stagesCount += 1;
        stat.shoeIds.add(shoe.id);
        stat.totalWageRp += wageRp;
        if (wageApproved) {
          stat.approvedWageRp += wageRp;
        }
        techStatMap.set(techName, stat);
      }
      const qc = latestQcByAssignmentId.get(a.id);
      const activityTs =
        a.approvedAtMillis || a.completedAtMillis || a.startedAtMillis || a.claimedAtMillis || null;
      const qcInspectorName = qc?.inspectorName?.trim() || null;
      const qcParts: string[] = [];
      if (qcInspectorName) qcParts.push(`QC: ${qcInspectorName}`);
      else if (a.status === 'APPROVED' && !a.requireQc) qcParts.push('Auto-QC');
      else if (a.requireQc) qcParts.push('Wajib QC');
      if (a.reworkCount > 0) qcParts.push(`Rework ${a.reworkCount}x`);

      return {
        stageOrder: a.stageOrder,
        stageNumber: idx + 1,
        stageName: a.stageName,
        requiredSkill: a.requiredSkill,
        technicianName: hasTech ? techName : 'Belum diambil',
        hasTechnician: hasTech,
        wageRp,
        wageLabel: formatRupiah(wageRp),
        wageApproved,
        wageStatusLabel,
        statusCode: a.status,
        statusLabel: formatStageStatusLabel(a.status),
        activityMillis: activityTs,
        activityLabel: activityTs ? formatDateTime(activityTs) : '-',
        qcInspectorName,
        qcNote: qcParts.join(' | ') || '-',
        reworkCount: a.reworkCount,
      };
    });

    const techniciansInvolved = Array.from(techSet);
    const completedStages = stages.filter((st) => st.statusCode === 'APPROVED').length;
    const totalStages = Math.max(stages.length, shoe.totalStages || 0);
    const shoeTotalWageRp = stages.reduce((sum, st) => sum + st.wageRp, 0);
    const shoeApprovedWageRp = stages.reduce((sum, st) => sum + (st.wageApproved ? st.wageRp : 0), 0);
    const shoePendingWageRp = Math.max(0, shoeTotalWageRp - shoeApprovedWageRp);
    const shoeLabelParts = [shoe.brand, shoe.model || ''].filter(Boolean).join(' ');

    items.push({
      shoeId: shoe.id,
      shoeCode: shoe.shoeCode,
      queueCode: shoe.queueCode || '-',
      orderNumber: shoe.orderNumber,
      customerLabel: customerName,
      shoeDisplay: shoe.color ? `${shoeLabelParts} (${shoe.color})` : shoeLabelParts,
      serviceName: shoe.serviceName,
      shoeStatus: shoe.status,
      shoeStatusLabel: formatShoeStatusLabel(shoe),
      createdAt: shoe.createdAt,
      createdAtLabel: formatDate(shoe.createdAt),
      techniciansInvolved,
      techniciansSummary:
        techniciansInvolved.length > 0 ? techniciansInvolved.join(', ') : 'Belum ada teknisi',
      completedStages,
      totalStages,
      totalWageRp: shoeTotalWageRp,
      approvedWageRp: shoeApprovedWageRp,
      pendingWageRp: shoePendingWageRp,
      stages,
    });
  }

  const technicianSummary = Array.from(techStatMap.entries())
    .map(([technicianName, data]) => ({
      technicianName,
      stagesCount: data.stagesCount,
      shoesCount: data.shoeIds.size,
      totalWageRp: data.totalWageRp,
      approvedWageRp: data.approvedWageRp,
    }))
    .sort((a, b) => b.totalWageRp - a.totalWageRp || b.stagesCount - a.stagesCount || a.technicianName.localeCompare(b.technicianName));

  const totalWageRp = items.reduce((s, item) => s + item.totalWageRp, 0);
  const approvedWageRp = items.reduce((s, item) => s + item.approvedWageRp, 0);
  const pendingWageRp = Math.max(0, totalWageRp - approvedWageRp);
  const monthLabel = formatPeriodMonthLabel(monthKey);
  const orderNumberFilter =
    orderFilter?.orderNumber || (orderFilter?.orderId ? orderById.get(orderFilter.orderId)?.orderNumber : undefined);

  return {
    monthKey,
    monthLabel,
    orderNumberFilter,
    scopeTitle: orderNumberFilter ? `Order ${orderNumberFilter}` : monthLabel,
    shoes: items,
    totalShoes: items.length,
    completedShoes: items.filter((s) => s.shoeStatus === 'COMPLETED' || s.shoeStatus === 'ARCHIVED').length,
    totalOrders: orderIdsSeen.size,
    totalStages: items.reduce((s, item) => s + item.stages.length, 0),
    completedStages: items.reduce((s, item) => s + item.completedStages, 0),
    totalWageRp,
    approvedWageRp,
    pendingWageRp,
    technicianSummary,
  };
}

/**
 * Generates a structured multi-page A4 landscape PDF detailing every shoe pair (for a month or a single order),
 * listing all technicians involved, every individual production stage with its technician, stage wage,
 * status, timestamp, and QC inspector — plus per-shoe and technician wage summaries.
 */
export function buildMonthlyShoeProductionPdfBytes(params: {
  report: MonthlyShoeProductionReport;
  shopName?: string;
  generatedBy?: string;
}): Uint8Array {
  const { report, shopName = 'ReShoes Banjarbaru', generatedBy = 'Admin / Owner' } = params;
  const pageWidth = 842;
  const pageHeight = 595;
  const marginX = 34;
  const usableWidth = pageWidth - marginX * 2; // 774pt

  const stageCols = [
    { header: 'Thp', widthPt: 24 },
    { header: 'Tahapan Pengerjaan', widthPt: 180 },
    { header: 'Skill', widthPt: 74 },
    { header: 'Teknisi Pengerja', widthPt: 120 },
    { header: 'Upah Tahap', widthPt: 90 },
    { header: 'Status Tahap', widthPt: 96 },
    { header: 'Waktu Aktivitas', widthPt: 94 },
    { header: 'QC / Keterangan', widthPt: 96 },
  ];

  const pageStreams: string[] = [];
  let commands: string[] = [];
  let cursorY = pageHeight - 36;

  const drawText = (x: number, y: number, text: string, size = 8.5, bold = false, rgb = '0.11 0.10 0.09') => {
    const font = bold ? '/F2' : '/F1';
    commands.push(`BT ${font} ${size} Tf ${rgb} rg ${x.toFixed(1)} ${y.toFixed(1)} Td (${toPdfSafeAscii(text)}) Tj ET`);
  };

  const drawRect = (x: number, y: number, w: number, h: number, fillRgb: string) => {
    commands.push(`q ${fillRgb} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f Q`);
  };

  const drawLine = (x1: number, y1: number, x2: number, y2: number, rgb = '0.84 0.82 0.79') => {
    commands.push(`q 0.55 w ${rgb} RG ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S Q`);
  };

  const pushPageBreak = () => {
    drawText(
      marginX,
      20,
      `${shopName} - Pengerjaan & Upah Tahapan (${report.scopeTitle}) - Halaman ${pageStreams.length + 1}`,
      7.5,
      false,
      '0.48 0.45 0.42',
    );
    pageStreams.push(commands.join('\n'));
    commands = [];
    drawDocHeader(false);
  };

  const drawDocHeader = (isFirstPage: boolean) => {
    cursorY = pageHeight - 34;
    drawRect(marginX, cursorY - 6, usableWidth, 24, '0.11 0.10 0.09');
    const heading = report.orderNumberFilter
      ? `RESHOES WORKSHOP - PENGERJAAN & RINCIAN UPAH TAHAPAN (${report.orderNumberFilter.toUpperCase()})`
      : `RESHOES WORKSHOP - LAPORAN PENGERJAAN & UPAH TAHAPAN (${report.monthLabel.toUpperCase()})`;
    drawText(marginX + 10, cursorY + 2, heading, 10.5, true, '0.98 0.96 0.92');
    cursorY -= 19;
    drawText(
      marginX,
      cursorY,
      `Workshop: ${shopName} | Periode/Scope: ${report.scopeTitle} | Dicetak oleh: ${generatedBy} | Waktu cetak: ${new Date().toLocaleString('id-ID')}`,
      7.8,
      false,
      '0.35 0.33 0.31',
    );
    cursorY -= 14;

    if (isFirstPage) {
      const kpis: ExportSummaryItem[] = [
        { label: 'Pasang Sepatu & Order', value: `${report.totalShoes} psg / ${report.totalOrders} order (${report.completedShoes} selesai)` },
        { label: 'Progres Tahapan Kerja', value: `${report.completedStages} / ${report.totalStages} tahap lulus QC` },
        { label: 'Total Upah Tahapan', value: formatRupiah(report.totalWageRp) },
        { label: 'Upah Diakui QC / Sisa', value: `${formatRupiah(report.approvedWageRp)} / ${formatRupiah(report.pendingWageRp)}` },
      ];
      const boxW = usableWidth / 4;
      kpis.forEach((item, i) => {
        const bx = marginX + i * boxW;
        drawRect(bx + 2, cursorY - 22, boxW - 5, 26, '0.96 0.95 0.93');
        drawText(bx + 8, cursorY - 5, item.label, 7, false, '0.45 0.42 0.39');
        drawText(bx + 8, cursorY - 16, truncateChars(item.value, 30), 8.4, true, '0.11 0.10 0.09');
      });
      cursorY -= 31;

      const techRecapText =
        report.technicianSummary.length > 0
          ? `Rincian Upah & Kontribusi Teknisi: ${report.technicianSummary
              .map(
                (t) =>
                  `${t.technicianName} (${t.stagesCount} tahap / ${t.shoesCount} psg | Upah ${formatRupiah(t.totalWageRp)}, Diakui ${formatRupiah(t.approvedWageRp)})`,
              )
              .join('; ')}`
          : 'Rincian Upah & Kontribusi Teknisi: Belum ada teknisi yang mengambil tahapan kerja.';
      const recapLines = wrapTextLines(techRecapText, 128);
      recapLines.forEach((line) => {
        drawText(marginX + 2, cursorY, line, 7.6, true, '0.24 0.21 0.18');
        cursorY -= 10.5;
      });
      cursorY -= 4;
    }
  };

  const drawStageTableHeader = (continuationShoeLabel?: string) => {
    if (continuationShoeLabel) {
      drawRect(marginX, cursorY - 12, usableWidth, 16, '0.93 0.91 0.88');
      drawText(marginX + 6, cursorY - 8, `${continuationShoeLabel} (lanjutan tahapan)`, 8, true, '0.15 0.13 0.11');
      cursorY -= 16;
    }
    drawRect(marginX, cursorY - 12, usableWidth, 15, '0.88 0.86 0.82');
    let cx = marginX + 4;
    stageCols.forEach((col) => {
      drawText(cx, cursorY - 8, col.header, 7.5, true, '0.12 0.11 0.10');
      cx += col.widthPt;
    });
    cursorY -= 15;
  };

  drawDocHeader(true);

  if (report.shoes.length === 0) {
    drawText(
      marginX + 6,
      cursorY - 16,
      `Tidak ada data pengerjaan sepatu pada ${report.scopeTitle}.`,
      9.5,
      false,
      '0.45 0.42 0.39',
    );
  } else {
    report.shoes.forEach((shoe, shoeIdx) => {
      const techLineText = `Teknisi Pengerja: ${shoe.techniciansSummary} | Total Upah Tahapan: ${formatRupiah(shoe.totalWageRp)} (Diakui QC: ${formatRupiah(shoe.approvedWageRp)})`;
      const techWrapped = wrapTextLines(techLineText, 124);
      const headerHeight = 32 + techWrapped.length * 10;
      const minNeededToStart = headerHeight + 15 + 18;

      if (cursorY - minNeededToStart < 34) {
        pushPageBreak();
      }

      drawRect(marginX, cursorY - headerHeight + 6, usableWidth, headerHeight, '0.95 0.94 0.91');
      drawLine(marginX, cursorY + 6, marginX + usableWidth, cursorY + 6, '0.32 0.29 0.26');

      const titleLine = `#${shoeIdx + 1} ${shoe.shoeCode}${shoe.queueCode && shoe.queueCode !== '-' ? ` / ${shoe.queueCode}` : ''} | ${shoe.orderNumber} | ${shoe.shoeDisplay}`;
      drawText(marginX + 7, cursorY - 5, truncateChars(titleLine, 122), 8.8, true, '0.10 0.09 0.08');

      const metaLine = `Pelanggan: ${shoe.customerLabel} | Layanan: ${shoe.serviceName} | Status: ${shoe.shoeStatusLabel} (${shoe.completedStages}/${shoe.totalStages} tahap) | Masuk: ${shoe.createdAtLabel}`;
      drawText(marginX + 7, cursorY - 16, truncateChars(metaLine, 132), 7.6, false, '0.32 0.29 0.27');

      let ty = cursorY - 27;
      techWrapped.forEach((line) => {
        drawText(marginX + 7, ty, line, 7.8, true, shoe.techniciansInvolved.length > 0 ? '0.13 0.35 0.20' : '0.55 0.28 0.12');
        ty -= 10;
      });

      cursorY -= headerHeight - 6;
      drawStageTableHeader();

      if (shoe.stages.length === 0) {
        drawText(marginX + 8, cursorY - 10, 'Belum ada tahapan kerja terdaftar pada pasang ini.', 7.6, false, '0.45 0.42 0.39');
        drawLine(marginX, cursorY - 14, marginX + usableWidth, cursorY - 14);
        cursorY -= 20;
      } else {
        shoe.stages.forEach((stg, rowIdx) => {
          const stageNameLines = wrapTextLines(stg.stageName, 34);
          const techNameLines = wrapTextLines(stg.technicianName, 22);
          const wageLines = [`${stg.wageLabel}`, `(${stg.wageStatusLabel})`];
          const lineCount = Math.max(stageNameLines.length, techNameLines.length, wageLines.length, 1);
          const rowHeight = Math.max(15, 5 + lineCount * 9.5);

          if (cursorY - rowHeight < 34) {
            pushPageBreak();
            drawStageTableHeader(`${shoe.shoeCode} (${shoe.orderNumber}) - ${shoe.shoeDisplay}`);
          }

          if (rowIdx % 2 === 1) {
            drawRect(marginX, cursorY - rowHeight + 3, usableWidth, rowHeight, '0.985 0.982 0.976');
          }

          const cellValues: string[][] = [
            [String(stg.stageNumber)],
            stageNameLines,
            [truncateChars(stg.requiredSkill, 14)],
            techNameLines,
            wageLines,
            [truncateChars(stg.statusLabel, 18)],
            [truncateChars(stg.activityLabel, 18)],
            [truncateChars(stg.qcNote, 19)],
          ];

          let cx = marginX + 4;
          cellValues.forEach((linesForCol, colIdx) => {
            linesForCol.forEach((txt, lineOffset) => {
              const isTechCol = colIdx === 3;
              const isWageCol = colIdx === 4;
              let rgb = '0.15 0.14 0.13';
              let bold = false;
              if (isTechCol) {
                rgb = stg.hasTechnician ? '0.10 0.25 0.45' : '0.52 0.48 0.44';
                bold = stg.hasTechnician;
              } else if (isWageCol) {
                if (lineOffset === 0) {
                  rgb = stg.wageApproved ? '0.10 0.40 0.22' : '0.15 0.14 0.13';
                  bold = true;
                } else {
                  rgb = stg.wageApproved ? '0.15 0.45 0.26' : '0.52 0.45 0.36';
                }
              }
              drawText(cx, cursorY - 7 - lineOffset * 9.5, txt, isWageCol && lineOffset === 1 ? 6.8 : 7.5, bold, rgb);
            });
            cx += stageCols[colIdx].widthPt;
          });

          drawLine(marginX, cursorY - rowHeight + 3, marginX + usableWidth, cursorY - rowHeight + 3, '0.90 0.89 0.87');
          cursorY -= rowHeight;
        });

        if (cursorY - 18 < 30) {
          pushPageBreak();
        }
        drawRect(marginX, cursorY - 13, usableWidth, 15, '0.94 0.96 0.94');
        drawText(
          marginX + 8,
          cursorY - 8.5,
          `Subtotal Upah Tahapan (${shoe.shoeCode}): Total ${formatRupiah(shoe.totalWageRp)}  |  Diakui/Lulus QC: ${formatRupiah(shoe.approvedWageRp)}  |  Estimasi/Proses: ${formatRupiah(shoe.pendingWageRp)}`,
          7.5,
          true,
          '0.12 0.34 0.20',
        );
        drawLine(marginX, cursorY - 13, marginX + usableWidth, cursorY - 13, '0.72 0.78 0.72');
        cursorY -= 21;
      }
    });
  }

  drawText(
    marginX,
    20,
    `${shopName} - Pengerjaan & Upah Tahapan (${report.scopeTitle}) - Halaman ${pageStreams.length + 1} (${report.totalShoes} pasang, ${report.totalStages} tahap, Total Upah ${formatRupiah(report.totalWageRp)})`,
    7.5,
    false,
    '0.48 0.45 0.42',
  );
  pageStreams.push(commands.join('\n'));

  return assemblePdf14Bytes(pageStreams, pageWidth, pageHeight);
}

export function exportMonthlyShoeProductionPdf(params: {
  monthKey: string;
  orders: Order[];
  shoes: Shoe[];
  assignments: WorkAssignment[];
  qcInspections?: QcInspection[];
  earnings?: TechnicianEarning[];
  orderFilter?: { orderId?: string; orderNumber?: string };
  shopName?: string;
  generatedBy?: string;
}): MonthlyShoeProductionReport {
  const report = buildMonthlyShoeProductionReport({
    monthKey: params.monthKey,
    orders: params.orders,
    shoes: params.shoes,
    assignments: params.assignments,
    qcInspections: params.qcInspections,
    earnings: params.earnings,
    orderFilter: params.orderFilter,
  });
  const bytes = buildMonthlyShoeProductionPdfBytes({
    report,
    shopName: params.shopName,
    generatedBy: params.generatedBy,
  });
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const safeOrderSlug = report.orderNumberFilter
    ? report.orderNumberFilter.replace(/[^a-zA-Z0-9_-]/g, '_')
    : '';
  const fileName = safeOrderSlug
    ? `pengerjaan-upah-order-${safeOrderSlug}.pdf`
    : `pengerjaan-sepatu-per-tahap-${params.monthKey}.pdf`;
  triggerBlobDownload(blob, fileName);
  return report;
}

export function exportMonthlyShoeProductionExcel(params: {
  monthKey: string;
  orders: Order[];
  shoes: Shoe[];
  assignments: WorkAssignment[];
  qcInspections?: QcInspection[];
  earnings?: TechnicianEarning[];
  orderFilter?: { orderId?: string; orderNumber?: string };
}): MonthlyShoeProductionReport {
  const report = buildMonthlyShoeProductionReport(params);

  const pairRows = report.shoes.map((s) => ({
    shoeCode: s.shoeCode,
    queueCode: s.queueCode,
    orderNumber: s.orderNumber,
    customerLabel: s.customerLabel,
    shoeDisplay: s.shoeDisplay,
    serviceName: s.serviceName,
    statusLabel: s.shoeStatusLabel,
    progress: `${s.completedStages}/${s.totalStages}`,
    technicians: s.techniciansSummary,
    totalWageRp: s.totalWageRp,
    approvedWageRp: s.approvedWageRp,
    createdAt: s.createdAtLabel,
  }));

  const stageRows = report.shoes.flatMap((s) =>
    s.stages.map((st) => ({
      orderNumber: s.orderNumber,
      shoeCode: s.shoeCode,
      shoeDisplay: s.shoeDisplay,
      customerLabel: s.customerLabel,
      serviceName: s.serviceName,
      stageNumber: st.stageNumber,
      stageName: st.stageName,
      requiredSkill: st.requiredSkill,
      technicianName: st.technicianName,
      wageRp: st.wageRp,
      wageStatusLabel: st.wageStatusLabel,
      statusLabel: st.statusLabel,
      activityLabel: st.activityLabel,
      qcNote: st.qcNote,
      reworkCount: st.reworkCount,
    })),
  );

  exportExcelWorkbook({
    fileName: `pengerjaan-sepatu-per-tahap-${params.monthKey}.xls`,
    sheets: [
      {
        sheetName: 'Per Pasang Sepatu',
        title: `Rekap Pengerjaan & Upah Tiap Pasang Sepatu (${report.scopeTitle})`,
        summary: [
          { label: 'Total Pasang Sepatu', value: `${report.totalShoes} pasang` },
          { label: 'Total Tahapan', value: `${report.completedStages}/${report.totalStages} selesai` },
          { label: 'Total Upah Tahapan', value: formatRupiah(report.totalWageRp) },
          { label: 'Upah Diakui QC', value: formatRupiah(report.approvedWageRp) },
          { label: 'Teknisi Terlibat', value: `${report.technicianSummary.length} teknisi` },
        ],
        columns: [
          { header: 'Kode Sepatu', key: 'shoeCode', width: 15 },
          { header: 'Antrean', key: 'queueCode', width: 12 },
          { header: 'No Order', key: 'orderNumber', width: 13 },
          { header: 'Pelanggan / Mitra', key: 'customerLabel', width: 22 },
          { header: 'Sepatu', key: 'shoeDisplay', width: 24 },
          { header: 'Layanan', key: 'serviceName', width: 24 },
          { header: 'Status', key: 'statusLabel', width: 15 },
          { header: 'Progres', key: 'progress', width: 10 },
          { header: 'Tim Teknisi Pengerja', key: 'technicians', width: 28 },
          { header: 'Total Upah Tahap (Rp)', key: 'totalWageRp', width: 18 },
          { header: 'Upah Diakui QC (Rp)', key: 'approvedWageRp', width: 18 },
          { header: 'Tanggal Masuk', key: 'createdAt', width: 15 },
        ],
        rows: pairRows,
      },
      {
        sheetName: 'Detail Per Tahapan',
        title: `Rincian Pengerjaan, Teknisi & Upah Per Tahapan (${report.scopeTitle})`,
        columns: [
          { header: 'No Order', key: 'orderNumber', width: 13 },
          { header: 'Kode Sepatu', key: 'shoeCode', width: 15 },
          { header: 'Sepatu', key: 'shoeDisplay', width: 22 },
          { header: 'Pelanggan / Mitra', key: 'customerLabel', width: 20 },
          { header: 'Layanan', key: 'serviceName', width: 22 },
          { header: 'Tahap Ke', key: 'stageNumber', width: 9 },
          { header: 'Nama Tahapan', key: 'stageName', width: 26 },
          { header: 'Skill', key: 'requiredSkill', width: 14 },
          { header: 'Teknisi Pengerja', key: 'technicianName', width: 22 },
          { header: 'Upah Tahap (Rp)', key: 'wageRp', width: 16 },
          { header: 'Status Upah', key: 'wageStatusLabel', width: 13 },
          { header: 'Status Tahap', key: 'statusLabel', width: 18 },
          { header: 'Waktu Aktivitas', key: 'activityLabel', width: 19 },
          { header: 'QC / Keterangan', key: 'qcNote', width: 22 },
          { header: 'Rework', key: 'reworkCount', width: 8 },
        ],
        rows: stageRows,
      },
    ],
  });

  return report;
}

