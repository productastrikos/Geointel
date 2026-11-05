import { useEffect, useState } from 'react';

const NAMES = [
  'app-accent', 'app-teal', 'app-info', 'app-warning', 'app-success', 'app-danger', 'app-violet', 'app-advisory',
  'app-text', 'app-text-muted', 'app-text-faint', 'app-border', 'app-border-strong', 'app-panel', 'app-bg-elevated',
  'app-surface', 'app-surface-soft', 'app-surface-raised', 'app-chart-grid', 'app-chart-tooltip-bg', 'app-chart-tooltip-border',
  'app-success-bar', 'app-warning-bar', 'app-danger-bar',
  'app-series-1', 'app-series-1-fill', 'app-chart-ref', 'app-forecast', 'app-forecast-band', 'app-forecast-ghost',
] as const;

export type Tokens = Record<(typeof NAMES)[number], string>;

function read(): Tokens {
  const cs = getComputedStyle(document.body);
  return Object.fromEntries(NAMES.map((n) => [n, cs.getPropertyValue('--' + n).trim()])) as Tokens;
}

export function useTokens(theme: string): Tokens {
  const [t, setT] = useState<Tokens>(read);
  useEffect(() => {
    setT(read());
  }, [theme]);
  return t;
}

/** Categorical order from §14 — never shuffled. */
export const seriesFor = (t: Tokens) => [
  t['app-series-1'], t['app-teal'], t['app-info'], t['app-warning'], t['app-success'], t['app-danger'], t['app-text-faint'],
];

export const barToneToken = (t: Tokens, tone?: string): string => {
  switch (tone) {
    case 'success': return t['app-success-bar'];
    case 'warning': return t['app-warning-bar'];
    case 'danger': return t['app-danger-bar'];
    default: return t['app-series-1'];
  }
};
