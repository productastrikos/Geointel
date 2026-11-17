import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceArea, ResponsiveContainer,
} from 'recharts';
import { useStore } from '../../store/uiStore';
import { useTokens } from '../../lib/tokens';
import type { KpiInsight, KpiPolarity } from '@shared';

export function TrendChart({
  series, showForecast, showCompare, fmt, label, target, targetLabel,
  thresholdWarning, thresholdCritical, polarity, stepped,
  dangerMark, dangerMarkLabel, height, yMax,
}: {
  series: KpiInsight['series']; showForecast: boolean; showCompare: boolean; fmt: (v: number) => string; label: string;
  target?: number; targetLabel?: string;
  thresholdWarning?: number; thresholdCritical?: number; polarity?: KpiPolarity; stepped?: boolean;
  dangerMark?: number; dangerMarkLabel?: string;
  height?: number; yMax?: number;
}) {
  const theme = useStore((st) => st.theme);
  const t = useTokens(theme);

  const rows = series.map((p) => ({
    l: p.t,
    actual: p.actual ?? null,
    previous: showCompare ? p.previous ?? null : null,
    forecast: showForecast ? p.forecast ?? null : null,
    bandBase: showForecast ? p.bandLow ?? null : null,
    bandDelta: showForecast && p.bandLow != null && p.bandHigh != null ? p.bandHigh - p.bandLow : null,
    eventLabel: p.events && p.events.length > 0 ? p.events.join(', ') : null,
    eventY: p.actual ?? p.forecast ?? null,
  }));
  const last = [...series].reverse().find((p) => p.actual != null)?.actual ?? 0;
  const lineType = stepped ? 'stepAfter' : 'monotone';

  const tick = { fill: t['app-text-faint'], fontSize: 9.5, fontFamily: 'Lato' };

  // Which side of warning/critical is "bad" depends on polarity — the band always sits there.
  const hasThresholds = thresholdWarning != null && thresholdCritical != null && polarity && polarity !== 'neutral';
  const worseIsHigher = polarity === 'lower_better' || polarity === 'target_band';

  return (
    <div role="img" aria-label={`${label} trend, latest ${fmt(last)}`}>
      <ResponsiveContainer width="100%" height={height ?? 200}>
        <ComposedChart data={rows} margin={{ top: 8, right: 6, left: -8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={t['app-chart-grid']} />
          <XAxis dataKey="l" tick={tick} axisLine={{ stroke: t['app-border'] }} tickLine={false} minTickGap={18} />
          <YAxis tick={tick} tickFormatter={fmt} axisLine={false} tickLine={false} tickCount={5} width={46} domain={['auto', yMax != null ? yMax : 'auto']} />
          <Tooltip
            formatter={(v: any, name: string, { payload }: any) => (name === 'Actual' && payload.eventLabel ? `${fmt(Number(v))} — ${payload.eventLabel}` : fmt(Number(v)))}
            contentStyle={{ background: t['app-chart-tooltip-bg'], border: `1px solid ${t['app-chart-tooltip-border']}`, borderRadius: 8, fontFamily: 'Lato', fontSize: 11 }}
            labelStyle={{ color: t['app-text'], fontWeight: 700 }}
            itemStyle={{ color: t['app-text-muted'] }}
            cursor={{ stroke: t['app-text-faint'], strokeOpacity: 0.4 }}
          />

          {hasThresholds && worseIsHigher && (
            <>
              <ReferenceArea y1={thresholdWarning} y2={thresholdCritical} fill={t['app-warning']} fillOpacity={0.07} ifOverflow="extendDomain" />
              <ReferenceArea y1={thresholdCritical} y2={thresholdCritical! * 2 + 10} fill={t['app-danger']} fillOpacity={0.07} ifOverflow="extendDomain" />
            </>
          )}
          {hasThresholds && !worseIsHigher && (
            <>
              <ReferenceArea y1={thresholdCritical} y2={thresholdWarning} fill={t['app-warning']} fillOpacity={0.07} ifOverflow="extendDomain" />
              <ReferenceArea y1={0} y2={thresholdCritical} fill={t['app-danger']} fillOpacity={0.07} ifOverflow="hidden" />
            </>
          )}

          {showForecast && (
            <>
              <Area dataKey="bandBase" stackId="band" stroke="none" fill="transparent" isAnimationActive={false} />
              <Area dataKey="bandDelta" stackId="band" stroke="none" fill={t['app-forecast-band']} fillOpacity={1} isAnimationActive={false} />
            </>
          )}
          <Area
            type={lineType as any} dataKey="actual" name="Actual" stroke={t['app-series-1']} strokeWidth={2} fill={t['app-series-1-fill']} fillOpacity={1}
            dot={(props: any) => (
              <g key={`event-dot-${props.index}`}>
                {props.payload.eventLabel && <circle cx={props.cx} cy={props.cy} r={4} fill={t['app-danger']} stroke={t['app-bg-elevated']} strokeWidth={1.5} />}
              </g>
            )}
            activeDot={{ r: 4 }} isAnimationActive={false}
          />
          {showCompare && <Line type={lineType as any} dataKey="previous" name="Previous" stroke={t['app-chart-ref']} strokeWidth={1.5} strokeDasharray="2 3" dot={false} isAnimationActive={false} />}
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
              label={{ value: `${targetLabel ?? 'Target'} ${fmt(target)}`, position: 'insideBottomRight', fill: t['app-success'], fontSize: 9, fontWeight: 700 }}
            />
          )}
          {dangerMark != null && (
            <ReferenceLine
              y={dangerMark}
              stroke={t['app-danger']}
              strokeDasharray="4 3"
              label={{ value: dangerMarkLabel ?? 'Danger mark', position: 'insideBottomRight', fill: t['app-danger'], fontSize: 9, fontWeight: 700 }}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
