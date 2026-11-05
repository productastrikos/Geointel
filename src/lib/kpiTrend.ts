import type { KpiPolarity, KpiStatusValue, TrendDirection } from '@shared';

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
