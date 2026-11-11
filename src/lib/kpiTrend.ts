import type { KpiPolarity, KpiStatusValue, TrendDirection } from '@shared';
import { computeKpiStatus, trendDirection as simTrendDirection, trendPct as simTrendPct } from '@simulation';

/** How far back the live card's own trend badge looks, in simulated ticks — matches the "value ~60
 * ticks ago" comparison window (not the server's much-less-frequent persisted-snapshot interval). */
export const LIVE_TREND_LOOKBACK_TICKS = 60;

export interface KpiHistoryEntry { tick: number; kpis: Record<string, number>; }

/**
 * The live card's own trend, computed client-side from its own rolling tick history rather than the
 * REST-load-time snapshot (`KpiTileDef.trendDirection`/`trendPct`), which only updates on the next
 * page fetch and would otherwise go stale while the WS-fed value keeps moving every tick — exactly
 * what let a card sit on "No change" while its own number silently drifted. Falls back to the oldest
 * entry seen so far while under 60 ticks of local history (e.g. right after connecting), and to
 * `null` (caller keeps the REST-provided trend) when there is no earlier reading at all yet.
 */
export function liveTrendFor(
  history: KpiHistoryEntry[], currentTick: number, key: string, currentValue: number,
): { direction: TrendDirection; pct: number } | null {
  const targetTick = currentTick - LIVE_TREND_LOOKBACK_TICKS;
  let picked: KpiHistoryEntry | undefined;
  let oldest: KpiHistoryEntry | undefined;
  for (const entry of history) {
    if (entry.kpis[key] === undefined) continue;
    if (!oldest) oldest = entry;
    if (entry.tick <= targetTick) picked = entry;
  }
  const base = picked ?? oldest;
  if (!base || base.tick === currentTick) return null;
  const previousValue = base.kpis[key];
  return { direction: simTrendDirection(currentValue, previousValue), pct: simTrendPct(currentValue, previousValue) };
}

/**
 * The live card's own status, computed client-side by the exact same rule the server uses
 * (`computeKpiStatus`, shared from `simulation/`) against the live value already streaming over the
 * WS — never a second, independently-drifting copy of the rule, just the identical function
 * evaluated every tick instead of only at the last REST fetch. This is what keeps the status badge,
 * the threshold dots and the AI advisory text from ever disagreeing about whether a KPI is critical.
 */
export function liveStatusFor(
  label: string, value: number, unit: string | undefined, polarity: KpiPolarity | undefined,
  target: number | undefined, thresholdWarning: number | undefined, thresholdCritical: number | undefined,
): KpiStatusValue | null {
  if (!polarity || thresholdWarning === undefined || thresholdCritical === undefined) return null;
  return computeKpiStatus(label, value, unit, polarity, target ?? null, thresholdWarning, thresholdCritical).status;
}

export type TrendTone = 'good' | 'watch' | 'bad' | 'neutral';

/**
 * The one trend-badge colour rule, shared by the card and the drawer, so a KPI's arrow is never
 * green in one place and red in the other:
 * - `critical` status -> red, regardless of direction (worsening or not — being critical is bad).
 * - neutral-polarity KPIs, or a change under 0.1%, -> grey (nothing meaningful to react to).
 * - otherwise: moving the right way for this KPI's polarity (or, for a target-band KPI, currently
 *   on_track) -> green; moving the wrong way -> amber if `watch`, amber if still `on_track` too
 *   (a pre-warning nudge), red only once `critical` (already handled above).
 */
export function trendTone(args: {
  status: KpiStatusValue;
  direction: TrendDirection;
  trendPct: number;
  polarity: KpiPolarity;
}): TrendTone {
  const { status, direction, trendPct, polarity } = args;
  if (status === 'critical') return 'bad';
  if (polarity === 'neutral' || direction === 'flat' || Math.abs(trendPct) < 0.1) return 'neutral';

  const goodDirection: TrendDirection | null =
    polarity === 'higher_better' ? 'up' : polarity === 'lower_better' ? 'down' : null;
  const isGoodMove = polarity === 'target_band' ? status === 'on_track' : direction === goodDirection;

  return isGoodMove ? 'good' : 'watch';
}
