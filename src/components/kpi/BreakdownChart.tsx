import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useStore } from '../../store/uiStore';
import { useTokens } from '../../lib/tokens';
import type { KpiInsight } from '@shared';

export function BreakdownChart({
  rows, fmt, onPick,
}: { rows: KpiInsight['breakdown']; fmt: (v: number) => string; onPick: (label: string) => void }) {
  const theme = useStore((s) => s.theme);
  const t = useTokens(theme);
  const height = Math.max(130, rows.length * 26 + 24);

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid horizontal={false} stroke={t['app-chart-grid']} />
        <XAxis type="number" domain={[0, 'dataMax']} tickFormatter={fmt} tick={{ fill: t['app-text-faint'], fontSize: 9.5 }} axisLine={false} tickLine={false} tickCount={3} />
        <YAxis type="category" dataKey="label" width={140} tick={{ fill: t['app-text-muted'], fontSize: 10.5, fontWeight: 700 }} axisLine={false} tickLine={false} />
        <Tooltip formatter={(v: any) => fmt(Number(v))} contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontSize: 11 }} cursor={{ fill: t['app-accent'], fillOpacity: 0.06 }} />
        <Bar dataKey="value" name="Actual" radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} cursor="pointer" fill={t['app-accent']} onClick={(r: any) => onPick(r.label)} />
      </BarChart>
    </ResponsiveContainer>
  );
}
