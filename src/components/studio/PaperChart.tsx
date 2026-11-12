/** Fixed BISG paper palette — theme-independent, per spec §9.3. Preview-only; the server renders its own paper charts for the actual export. */
const INK = '#2F2E33';
const ACCENT = '#1F4E96';
const FORECAST = '#2F5FB8';
const BAND = 'rgba(31,78,150,0.14)';
const REF = '#7D7A91';
const GRID = 'rgba(53,50,72,0.1)';

export interface PaperSeriesPoint {
  t: string;
  actual?: number;
  previous?: number;
  forecast?: number;
  bandLow?: number;
  bandHigh?: number;
}

export function PaperTrendChart({ series }: { series: PaperSeriesPoint[] }) {
  const w = 660, h = 180, pad = 28;
  const all = series.flatMap((p) => [p.actual, p.forecast, p.bandHigh]).filter((v): v is number => v != null);
  const max = Math.max(1, ...all) * 1.08;
  const n = Math.max(1, series.length - 1);
  const x = (i: number) => pad + (i / n) * (w - pad * 2);
  const y = (v: number) => h - pad - (v / max) * (h - pad * 1.6);
  const nowIndex = Math.max(0, series.findIndex((p) => p.t === 'NOW'));

  const linePath = (key: 'actual' | 'previous' | 'forecast') => {
    let d = '';
    series.forEach((p, i) => {
      const v = p[key];
      if (v == null) return;
      d += (d ? ' L ' : 'M ') + x(i).toFixed(1) + ' ' + y(v).toFixed(1);
    });
    return d;
  };
  const bandPath = () => {
    const pts: string[] = [];
    series.forEach((p, i) => { if (p.bandHigh != null) pts.push(x(i) + ',' + y(p.bandHigh)); });
    for (let i = series.length - 1; i >= 0; i--) {
      const v = series[i].bandLow;
      if (v != null) pts.push(x(i) + ',' + y(v));
    }
    return pts.length ? 'M ' + pts.join(' L ') + ' Z' : '';
  };

  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Trend and forecast chart">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1={pad} x2={w - pad} y1={h - pad - f * (h - pad * 1.6)} y2={h - pad - f * (h - pad * 1.6)} stroke={GRID} strokeWidth={1} />
      ))}
      <path d={bandPath()} fill={BAND} />
      <path d={linePath('actual')} fill="none" stroke={ACCENT} strokeWidth={2} />
      <path d={linePath('previous')} fill="none" stroke={REF} strokeWidth={1.5} strokeDasharray="2 3" />
      <path d={linePath('forecast')} fill="none" stroke={FORECAST} strokeWidth={2} strokeDasharray="5 4" />
      <line x1={x(nowIndex)} x2={x(nowIndex)} y1={pad * 0.3} y2={h - pad} stroke={REF} strokeDasharray="2 3" />
      <text x={x(nowIndex) + 4} y={pad} fontSize="9" fontWeight="700" fill={REF}>NOW</text>
    </svg>
  );
}

export function PaperBreakdownChart({ rows }: { rows: { label: string; value: number }[] }) {
  const w = 660;
  const rowH = 26;
  const h = rows.length * rowH + 16;
  const max = Math.max(1, ...rows.map((r) => r.value)) * 1.1;
  const labelW = 150;
  const barMax = w - labelW - 50;

  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Breakdown chart">
      {rows.map((r, i) => {
        const yc = i * rowH + 14;
        const bw = (r.value / max) * barMax;
        return (
          <g key={r.label}>
            <text x={0} y={yc + 4} fontSize="10.5" fontWeight="700" fill={INK}>{r.label.length > 20 ? r.label.slice(0, 19) + '…' : r.label}</text>
            <rect x={labelW} y={yc - 6} width={bw} height={11} rx={3} fill={ACCENT} />
            <text x={labelW + bw + 6} y={yc + 4} fontSize="9.5" fill={INK}>{Math.round(r.value).toLocaleString('en-IN')}</text>
          </g>
        );
      })}
    </svg>
  );
}
