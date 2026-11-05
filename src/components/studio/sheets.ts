import type { DocSection } from '../../store/uiStore';

export interface Sheet {
  name: string;
  cols: string[];
  rows: (string | number)[][];
}

export function buildSheets(sections: DocSection[]): Sheet[] {
  const sheets: Sheet[] = [];

  for (const sec of sections) {
    if (sec.include === false) continue;
    if (sec.type === 'kpis') {
      sheets.push({
        name: 'Summary',
        cols: ['Metric', 'Value', 'Note'],
        rows: (sec.data as { label: string; value: string; sub?: string }[]).map((d) => [d.label, d.value, d.sub ?? '']),
      });
    } else if (sec.type === 'chart' && sec.data?.kind === 'trend') {
      const series = sec.data.series as { t: string; actual?: number; previous?: number; forecast?: number; bandLow?: number; bandHigh?: number }[];
      sheets.push({
        name: sec.title.slice(0, 28),
        cols: ['Period', 'Actual', 'Forecast', 'Lower (95%)', 'Upper (95%)', 'Previous period'],
        rows: series.map((p) => [p.t, p.actual ?? '', p.forecast ?? '', p.bandLow ?? '', p.bandHigh ?? '', p.previous ?? '']),
      });
    } else if (sec.type === 'chart' && sec.data?.kind === 'breakdown') {
      const rows = sec.data.rows as { label: string; value: number }[];
      sheets.push({
        name: sec.title.slice(0, 28),
        cols: ['Category', 'Value'],
        rows: rows.map((r) => [r.label, Math.round(r.value)]),
      });
    } else if (sec.type === 'table') {
      sheets.push({ name: sec.title.slice(0, 28), cols: sec.data.cols, rows: sec.data.rows });
    } else if (sec.type === 'ai') {
      const a = sec.data as { headline: string; applied?: boolean };
      sheets.push({
        name: 'AI advisory',
        cols: ['Type', 'Text'],
        rows: [['Advisory' + (a.applied ? ' (applied)' : ''), a.headline]],
      });
    } else if (sec.type === 'text') {
      sheets.push({ name: sec.title.slice(0, 28), cols: ['Text'], rows: [[(sec.data as { body: string }).body]] });
    }
  }
  return sheets;
}
