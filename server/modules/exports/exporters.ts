import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import type { DocSpec, DocSectionSpec } from '@shared';

interface Sheet {
  name: string;
  cols: string[];
  rows: (string | number)[][];
}

/**
 * Flattens any export section into a real, multi-column table — the exact column layout the
 * Document Studio's own preview already uses (`src/components/studio/sheets.ts`'s `buildSheets`),
 * ported server-side so a downloaded file matches what was previewed. This replaces the old generic
 * `Object.entries()` dump, which produced nonsense rows like `series: [object Object],[object...]`
 * for chart sections — every chart/table/kpi/ai/text section now gets real columns.
 */
function sheetFor(section: DocSectionSpec): Sheet | null {
  const data = section.data as any;
  if (section.type === 'kpis') {
    const rows = (data as { label: string; value: string; sub?: string }[]) ?? [];
    return { name: section.title, cols: ['Metric', 'Value', 'Note'], rows: rows.map((d) => [d.label, d.value, d.sub ?? '']) };
  }
  if (section.type === 'chart' && data?.kind === 'trend') {
    const series = (data.series ?? []) as { t: string; actual?: number; previous?: number; forecast?: number; bandLow?: number; bandHigh?: number }[];
    return {
      name: section.title,
      cols: ['Period', 'Actual', 'Forecast', 'Lower (95%)', 'Upper (95%)', 'Previous period'],
      rows: series.map((p) => [p.t, p.actual ?? '', p.forecast ?? '', p.bandLow ?? '', p.bandHigh ?? '', p.previous ?? '']),
    };
  }
  if (section.type === 'chart' && data?.kind === 'breakdown') {
    const rows = (data.rows ?? []) as { label: string; value: number }[];
    return { name: section.title, cols: ['Category', 'Value'], rows: rows.map((r) => [r.label, Math.round(r.value)]) };
  }
  if (section.type === 'table') {
    return { name: section.title, cols: data?.cols ?? [], rows: data?.rows ?? [] };
  }
  if (section.type === 'ai') {
    const a = (data ?? {}) as { headline?: string; applied?: boolean };
    return { name: section.title, cols: ['Type', 'Text'], rows: [[`Advisory${a.applied ? ' (applied)' : ''}`, a.headline ?? '']] };
  }
  if (section.type === 'text') {
    return { name: section.title, cols: ['Text'], rows: [[(data as { body?: string })?.body ?? '']] };
  }
  // Generic fallback for anything else (incl. 'kv') — an array of flat objects, or one flat object.
  if (Array.isArray(data)) {
    return {
      name: section.title, cols: ['Item', 'Value'],
      rows: data.map((row: Record<string, unknown>) => {
        const entries = Object.entries(row ?? {});
        return [String(entries[0]?.[1] ?? ''), entries.slice(1).map(([, v]) => String(v)).join(' · ')];
      }),
    };
  }
  if (data && typeof data === 'object') {
    return { name: section.title, cols: ['Item', 'Value'], rows: Object.entries(data).map(([k, v]) => [k, String(v)]) };
  }
  if (typeof data === 'string') return { name: section.title, cols: ['Text'], rows: [[data]] };
  return { name: section.title, cols: [], rows: [] };
}

const MAX_ROWS_PER_SECTION = 500;

function padCols(vals: string[], widths: number[]): string {
  return vals.map((v, i) => v.padEnd(widths[i] ?? v.length)).join('  ');
}

export async function buildPdf(spec: DocSpec): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(20).fillColor('#2F2E33').text(spec.title, { align: 'left' });
    if (spec.subtitle) doc.fontSize(11).fillColor('#5B5870').text(spec.subtitle);
    if (spec.filters) doc.fontSize(9).fillColor('#7D7A91').text(spec.filters);
    doc.fontSize(8).fillColor('#A9A6BA').text('SIMULATED DATA — for demonstration only', { align: 'right' });
    doc.moveDown(1);

    for (const section of spec.sections) {
      if (section.include === false) continue;
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold').fontSize(13).fillColor('#5B4BC4').text(section.title);
      doc.moveDown(0.25);
      const sheet = sheetFor(section);
      if (!sheet || sheet.rows.length === 0) {
        doc.font('Helvetica').fontSize(10).fillColor('#2F2E33').text('No data for this section.');
        continue;
      }
      const rows = sheet.rows.slice(0, MAX_ROWS_PER_SECTION).map((r) => r.map((v) => String(v)));
      const widths = sheet.cols.map((c, i) => Math.min(28, Math.max(c.length, ...rows.map((r) => (r[i] ?? '').length), 4) + 1));
      doc.font('Courier-Bold').fontSize(8.5).fillColor('#2F2E33').text(padCols(sheet.cols, widths));
      doc.font('Courier').fontSize(8.5).fillColor('#2F2E33');
      for (const r of rows) doc.text(padCols(r, widths));
      if (sheet.rows.length > MAX_ROWS_PER_SECTION) {
        doc.font('Helvetica-Oblique').fontSize(8).fillColor('#7D7A91').text(`+ ${sheet.rows.length - MAX_ROWS_PER_SECTION} more rows (truncated)`);
      }
      doc.font('Helvetica');
    }

    doc.end();
  });
}

export async function buildExcel(spec: DocSpec): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ASTRIKOS GEOINTEL';
  const summary = wb.addWorksheet('Summary');
  summary.addRow([spec.title]);
  if (spec.subtitle) summary.addRow([spec.subtitle]);
  if (spec.filters) summary.addRow([spec.filters]);
  summary.addRow(['SIMULATED DATA — for demonstration only']);
  summary.getRow(1).font = { bold: true, size: 14 };

  for (const section of spec.sections) {
    if (section.include === false) continue;
    const name = section.title.slice(0, 31).replace(/[\\/*?:[\]]/g, ' ');
    const sheet = wb.addWorksheet(name || `Sheet${wb.worksheets.length}`);
    const data = sheetFor(section);
    const cols = data?.cols.length ? data.cols : ['Item', 'Value'];
    sheet.addRow(cols).font = { bold: true };
    for (const r of data?.rows ?? []) sheet.addRow(r);
    sheet.columns.forEach((c) => { c.width = 28; });
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export function buildCsv(spec: DocSpec): string {
  const lines: string[] = [];
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  lines.push(esc(spec.title));
  if (spec.subtitle) lines.push(esc(spec.subtitle));
  lines.push(esc('SIMULATED DATA — for demonstration only'));
  lines.push('');
  for (const section of spec.sections) {
    if (section.include === false) continue;
    lines.push(esc(section.title));
    const sheet = sheetFor(section);
    const cols = sheet?.cols.length ? sheet.cols : ['Item', 'Value'];
    lines.push(cols.map(esc).join(','));
    for (const r of sheet?.rows ?? []) lines.push(r.map((v) => esc(String(v))).join(','));
    lines.push('');
  }
  return '﻿' + lines.join('\r\n');
}

export async function buildPng(spec: DocSpec): Promise<Buffer> {
  const width = 1100;
  const sections = spec.sections.filter((s) => s.include !== false);
  const ROWS_PER_SECTION_PREVIEW = 4;
  const height = 110 + sections.reduce((h) => h + 30 + ROWS_PER_SECTION_PREVIEW * 18, 0);
  const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  let y = 92;
  const lines: string[] = [];
  for (const section of sections) {
    lines.push(`<text x="40" y="${y}" font-family="monospace" font-size="15" fill="#5B4BC4" font-weight="600">${escXml(section.title)}</text>`);
    y += 22;
    const sheet = sheetFor(section);
    if (sheet && sheet.cols.length > 0) {
      lines.push(`<text x="56" y="${y}" font-family="monospace" font-size="11" fill="#5B5870" font-weight="600">${escXml(sheet.cols.join('   '))}</text>`);
      y += 18;
      for (const r of sheet.rows.slice(0, ROWS_PER_SECTION_PREVIEW)) {
        lines.push(`<text x="56" y="${y}" font-family="monospace" font-size="11" fill="#2F2E33">${escXml(r.map((v) => String(v)).join('   '))}</text>`);
        y += 18;
      }
      if (sheet.rows.length > ROWS_PER_SECTION_PREVIEW) {
        lines.push(`<text x="56" y="${y}" font-family="monospace" font-size="10" fill="#A9A6BA">+ ${sheet.rows.length - ROWS_PER_SECTION_PREVIEW} more rows — see the PDF/Excel/CSV export for the full table</text>`);
        y += 18;
      }
    }
    y += 10;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="#FFFFFF"/>
    <text x="40" y="44" font-family="sans-serif" font-size="24" fill="#2F2E33" font-weight="700">${escXml(spec.title)}</text>
    ${spec.subtitle ? `<text x="40" y="66" font-family="sans-serif" font-size="13" fill="#5B5870">${escXml(spec.subtitle)}</text>` : ''}
    <text x="${width - 40}" y="26" text-anchor="end" font-family="sans-serif" font-size="10" fill="#A9A6BA">SIMULATED DATA</text>
    ${lines.join('\n')}
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}
