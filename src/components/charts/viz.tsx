import type { ReactNode } from 'react';
import { BarChart3 } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useTokens, type Tokens } from '../../lib/tokens';

/**
 * Shared chart kit for the analytics pages. One data colour (blue) for plain magnitude, and the fixed
 * status palette (good / warning / critical) wherever a bar's colour means a state — every such chart
 * ships a legend that names each colour, so meaning never rests on hue alone. Marks use these values;
 * text and gridlines use the app's own tokens so charts sit naturally on the panel surface.
 */
const LIGHT = {
  series: '#2a78d6', seriesFill: 'rgba(42, 120, 214, 0.16)',
  good: '#0ca30c', warning: '#fab219', critical: '#d03b3b', ref: '#6b6a66', surface: '#fcfcfb',
};
const DARK = {
  series: '#3987e5', seriesFill: 'rgba(57, 135, 229, 0.20)',
  good: '#0ca30c', warning: '#fab219', critical: '#e0524f', ref: '#a8a79f', surface: '#1a1a19',
};

export type Viz = typeof LIGHT & {
  t: Tokens;
  axisText: string;
  title: string;
  value: string;
  grid: string;
  axisLine: string;
  tooltipBg: string;
  tooltipBorder: string;
};

export function useViz(): Viz {
  const theme = useStore((s) => s.theme);
  const t = useTokens(theme);
  const base = theme === 'dark' ? DARK : LIGHT;
  return {
    ...base, t,
    axisText: t['app-text-muted'], title: t['app-text-muted'], value: t['app-text'],
    grid: t['app-chart-grid'], axisLine: t['app-border'],
    tooltipBg: t['app-chart-tooltip-bg'], tooltipBorder: t['app-chart-tooltip-border'],
  };
}

export const CHART_MARGIN = { top: 24, right: 20, bottom: 8, left: 8 };

/** A rounded axis scale (0, 2, 4, 6 …) with headroom above the data, so the top tick is never an odd
 * number like 11 and value labels above the tallest bar never clip. `whole` keeps ticks as integers. */
export function niceScale(max: number, { count = 4, whole = false }: { count?: number; whole?: boolean } = {}) {
  const padded = Math.max(max, 1) * 1.15;
  const raw = padded / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  let step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  if (whole) step = Math.max(1, Math.round(step));
  const top = Math.ceil(padded / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  return { top, ticks };
}

/** Value-label styling: a surface-coloured halo keeps the number legible where a reference line or
 * gridline passes behind it. */
export function labelProps(vz: Viz) {
  return { fill: vz.value, fontSize: 11, fontWeight: 600, stroke: vz.t['app-panel'], strokeWidth: 4, style: { paintOrder: 'stroke' } } as const;
}

export function axisTitle(value: string, vz: Viz, axis: 'x' | 'y') {
  return axis === 'x'
    ? { value, position: 'insideBottom' as const, offset: -4, fill: vz.title, fontSize: 11, fontWeight: 600 }
    : { value, angle: -90, position: 'insideLeft' as const, offset: 6, fill: vz.title, fontSize: 11, fontWeight: 600, style: { textAnchor: 'middle' as const } };
}

/** Tick that shortens long labels with an ellipsis (full text stays in the hover title) so category
 * labels never wrap onto each other or run under the neighbouring axis. */
export function TruncTick({ x = 0, y = 0, payload, fill, max = 14, anchor = 'middle', dy = 14, dx = 0 }: {
  x?: number; y?: number; payload?: { value: string | number }; fill: string; max?: number;
  anchor?: 'start' | 'middle' | 'end'; dy?: number; dx?: number;
}) {
  const text = String(payload?.value ?? '');
  const shown = text.length > max ? `${text.slice(0, max - 1)}…` : text;
  return (
    <g transform={`translate(${x},${y})`}>
      <title>{text}</title>
      <text dx={dx} dy={dy} textAnchor={anchor} fill={fill} fontSize={11}>{shown}</text>
    </g>
  );
}

export interface LegendItem { label: string; color: string; kind?: 'box' | 'line' | 'dash' }

/** Legend row under a chart — swatch shape mirrors the mark (box = bar/area, line, dashed = reference). */
export function ChartLegend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="viz-legend" aria-label="Chart legend">
      {items.map((it) => (
        <li key={it.label}>
          <span
            className={`viz-swatch ${it.kind === 'line' ? 'is-line' : it.kind === 'dash' ? 'is-dash' : ''}`}
            style={it.kind === 'dash' ? { borderTopColor: it.color } : { background: it.color }}
            aria-hidden="true"
          />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

interface TooltipPayload { name?: string; value?: number | string; color?: string; payload?: Record<string, unknown> }

/** Hover tooltip: a titled card with one row per series — value formatted by the caller. */
export function VizTooltip({ active, payload, label, vz, format, swatch }: {
  active?: boolean; payload?: TooltipPayload[]; label?: string | number; vz: Viz;
  format: (value: number, name: string) => string;
  swatch?: (row: Record<string, unknown>) => string | undefined;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="viz-tooltip" style={{ background: vz.tooltipBg, borderColor: vz.tooltipBorder, color: vz.value }}>
      {label !== undefined && <div className="viz-tooltip-title">{label}</div>}
      {payload.map((p, i) => {
        const color = (p.payload && swatch?.(p.payload)) ?? p.color;
        return (
          <div className="viz-tooltip-row" key={i}>
            <span className="viz-swatch" style={{ background: color }} aria-hidden="true" />
            <span>{p.name}</span>
            <strong>{format(Number(p.value ?? 0), String(p.name ?? ''))}</strong>
          </div>
        );
      })}
    </div>
  );
}

export function ChartEmpty({ title, body }: { title: string; body: ReactNode }) {
  return (
    <div className="viz-empty">
      <BarChart3 size={22} aria-hidden="true" />
      <strong>{title}</strong>
      <span>{body}</span>
    </div>
  );
}
