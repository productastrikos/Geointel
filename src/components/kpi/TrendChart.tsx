import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer,
} from 'recharts';
import { useStore } from '../../store/uiStore';
import { useTokens } from '../../lib/tokens';
import type { KpiInsight } from '@shared';

export function TrendChart({
  series, showForecast, showCompare, fmt, label, target,
}: { series: KpiInsight['series']; showForecast: boolean; showCompare: boolean; fmt: (v: number) => string; label: string; target?: number }) {
  const theme = useStore((st) => st.theme);
  const t = useTokens(theme);

  const rows = series.map((p) => ({
    l: p.t,
    actual: p.actual ?? null,
    previous: showCompare ? p.previous ?? null : null,
    forecast: showForecast ? p.forecast ?? null : null,
    bandBase: showForecast ? p.bandLow ?? null : null,
    bandDelta: showForecast && p.bandLow != null && p.bandHigh != null ? p.bandHigh - p.bandLow : null,
  }));
  const last = [...series].reverse().find((p) => p.actual != null)?.actual ?? 0;

  const tick = { fill: t['app-text-faint'], fontSize: 9.5, fontFamily: 'Lato' };

  return (
    <div role="img" aria-label={`${label} trend, latest ${fmt(last)}`}>
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={rows} margin={{ top: 8, right: 6, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={t['app-chart-grid']} />
          <XAxis dataKey="l" tick={tick} axisLine={{ stroke: t['app-border'] }} tickLine={false} minTickGap={18} />
          <YAxis tick={tick} tickFormatter={fmt} axisLine={false} tickLine={false} tickCount={5} width={46} domain={['auto', 'auto']} />
          <Tooltip
            formatter={(v: any) => fmt(Number(v))}
            contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontFamily: 'Lato', fontSize: 11 }}
            labelStyle={{ color: t['app-text'], fontWeight: 700 }}
            itemStyle={{ color: t['app-text-muted'] }}
            cursor={{ stroke: t['app-text-faint'], strokeOpacity: 0.4 }}
          />
          {showForecast && (
            <>
              <Area dataKey="bandBase" stackId="band" stroke="none" fill="transparent" isAnimationActive={false} />
              <Area dataKey="bandDelta" stackId="band" stroke="none" fill={t['app-forecast-band']} fillOpacity={1} isAnimationActive={false} />
            </>
          )}
          <Area type="monotone" dataKey="actual" name="Actual" stroke={t['app-series-1']} strokeWidth={2} fill={t['app-series-1-fill']} fillOpacity={1} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
          {showCompare && <Line type="monotone" dataKey="previous" name="Previous" stroke={t['app-chart-ref']} strokeWidth={1.5} strokeDasharray="2 3" dot={false} isAnimationActive={false} />}
          {showForecast && <Line type="monotone" dataKey="forecast" name="Forecast" stroke={t['app-forecast']} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />}
          <ReferenceLine
            x="NOW"
            stroke={t['app-text-faint']}
            strokeDasharray="2 3"
            label={{ value: 'NOW', position: 'insideTopLeft', fill: t['app-text-faint'], fontSize: 9, fontWeight: 700 }}
          />
          {target != null && (
            <ReferenceLine
              y={target}
              stroke={t['app-success']}
              strokeDasharray="4 3"
              label={{ value: `Target ${fmt(target)}`, position: 'insideBottomRight', fill: t['app-success'], fontSize: 9, fontWeight: 700 }}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
