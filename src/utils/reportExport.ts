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
      if (ch === '•') return '*';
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

  // Assemble PDF 1.4 objects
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
