import type { KpiPolarity, KpiStatusValue } from '@shared';

export interface KpiStatusResult {
  status: KpiStatusValue;
  reason: string;
}

/**
 * The one status function — card, drawer/API, the alert engine's "KPI crossed critical" rule and
 * every export all compute `status` by calling this, never a second ad-hoc copy, so the displayed
 * status always matches the KPI card's own threshold-band dots (`thresholdSegments()` in
 * `src/components/kpi/KpiCard.tsx`, which these exact boundaries are written to match):
 *   higher_better: bad  value <= critical   watch  critical < value <= warning   good  value > warning
 *   lower_better:  good value <= warning    watch  warning < value <= critical   bad   value > critical
 *   target_band:   good |value-target| < |warning-target|   watch  < |critical-target|   bad  >=
 * Isomorphic (simulation/, not server/) so the browser-only static engine and the alert engine can
 * both call the exact same function the server does — no second, independently-drifting copy anywhere.
 */
export function computeKpiStatus(
  label: string, value: number, unit: string | undefined, polarity: KpiPolarity,
  target: number | null, thresholdWarning: number | null, thresholdCritical: number | null,
): KpiStatusResult {
  const u = unit ? ` ${unit}` : '';

  if (polarity === 'neutral') {
    return { status: 'on_track', reason: `${label} is tracked for visibility; no target-based status applies.` };
  }

  if (polarity === 'target_band' && target !== null && thresholdWarning !== null && thresholdCritical !== null) {
    const deviation = Math.abs(value - target);
    if (deviation >= Math.abs(thresholdCritical - target)) {
      return { status: 'critical', reason: `Critical: ${label.toLowerCase()} ${value}${u} is far outside the target band around ${target}${u}.` };
    }
    if (deviation >= Math.abs(thresholdWarning - target)) {
      return { status: 'watch', reason: `Watch: ${label.toLowerCase()} ${value}${u} is drifting from the target band around ${target}${u}.` };
    }
    return { status: 'on_track', reason: `On track: ${label.toLowerCase()} ${value}${u} is within the target band around ${target}${u}.` };
  }

  if (polarity === 'higher_better') {
    if (thresholdCritical !== null && value <= thresholdCritical) {
      return { status: 'critical', reason: `Critical: ${label.toLowerCase()} ${value}${u} is at or below the ${thresholdCritical}${u} critical limit.` };
    }
    if (thresholdWarning !== null && value <= thresholdWarning) {
      return { status: 'watch', reason: `Watch: ${label.toLowerCase()} ${value}${u} is at or below the ${thresholdWarning}${u} warning limit.` };
    }
    return { status: 'on_track', reason: `On track: ${label.toLowerCase()} ${value}${u} is above the ${thresholdWarning ?? target ?? value}${u} warning limit.` };
  }

  // lower_better — strictly-greater-than at each boundary, matching the card's own bands exactly
  // (a value sitting exactly on the warning/critical line stays in the better band, never tips early).
  if (thresholdCritical !== null && value > thresholdCritical) {
    return { status: 'critical', reason: `Critical: ${label.toLowerCase()} ${value}${u} exceeds the ${thresholdCritical}${u} limit.` };
  }
  if (thresholdWarning !== null && value > thresholdWarning) {
    return { status: 'watch', reason: `Watch: ${label.toLowerCase()} ${value}${u} exceeds the ${thresholdWarning}${u} warning level.` };
  }
  return { status: 'on_track', reason: `On track: ${label.toLowerCase()} ${value}${u} is within the ${thresholdWarning ?? target ?? value}${u} warning level.` };
}

export function trendDirection(value: number, previousValue: number): 'up' | 'down' | 'flat' {
  if (previousValue === 0) return value === 0 ? 'flat' : 'up';
  const pct = ((value - previousValue) / Math.abs(previousValue)) * 100;
  if (Math.abs(pct) < 0.5) return 'flat';
  return pct > 0 ? 'up' : 'down';
}

export function trendPct(value: number, previousValue: number): number {
  if (previousValue === 0) return value === 0 ? 0 : 100;
  return Math.round(((value - previousValue) / Math.abs(previousValue)) * 1000) / 10;
}
