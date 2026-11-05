import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import sharp from 'sharp';
import type { DocSpec, DocSectionSpec } from '@shared';

function rowsOf(section: DocSectionSpec): { label: string; value: string }[] {
  const data = section.data as unknown;
  if (Array.isArray(data)) {
    return data.map((row: Record<string, unknown>) => {
      const entries = Object.entries(row);
      return { label: String(entries[0]?.[1] ?? ''), value: entries.slice(1).map(([, v]) => String(v)).join(' · ') };
    });
  }
  if (data && typeof data === 'object') {
    return Object.entries(data as Record<string, unknown>).map(([k, v]) => ({ label: k, value: String(v) }));
  }
  if (typeof data === 'string') return [{ label: data, value: '' }];
  return [];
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
      doc.fontSize(13).fillColor('#5B4BC4').text(section.title);
      doc.moveDown(0.25);
      const rows = rowsOf(section);
      doc.fontSize(10).fillColor('#2F2E33');
      if (rows.length === 0) {
        doc.text('No data for this section.');
      }
      for (const r of rows) {
        doc.text(r.value ? `${r.label}:  ${r.value}` : r.label);
      }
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
    const rows = rowsOf(section);
    sheet.addRow(['Item', 'Value']).font = { bold: true };
    for (const r of rows) sheet.addRow([r.label, r.value]);
    sheet.columns.forEach((c) => { c.width = 36; });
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
    lines.push(['Item', 'Value'].map(esc).join(','));
    for (const r of rowsOf(section)) lines.push([r.label, r.value].map(esc).join(','));
    lines.push('');
  }
  return '﻿' + lines.join('\r\n');
}

export async function buildPng(spec: DocSpec): Promise<Buffer> {
  const width = 1000;
  const sectionCount = spec.sections.filter((s) => s.include !== false).length;
  const height = 220 + sectionCount * 34;
  const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  let y = 90;
  const lines: string[] = [];
  for (const section of spec.sections) {
    if (section.include === false) continue;
    lines.push(`<text x="40" y="${y}" font-family="sans-serif" font-size="16" fill="#5B4BC4" font-weight="600">${escXml(section.title)}</text>`);
    y += 26;
    const rows = rowsOf(section).slice(0, 1);
    for (const r of rows) {
      lines.push(`<text x="56" y="${y}" font-family="sans-serif" font-size="12" fill="#2F2E33">${escXml(r.label)}${r.value ? '  ' + escXml(r.value) : ''}</text>`);
      y += 20;
    }
    y += 8;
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
