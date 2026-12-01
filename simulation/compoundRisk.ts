import type { SimulationState } from './types.js';
import { haversineKm } from './geo.js';

/**
 * Forward-looking risk, as opposed to everything else in this package which reports what has already
 * happened. Two pure functions of `SimulationState` (so server, browser fallback and tests all agree):
 *
 *  1. `aftershockOutlook` — the probability of at least one M>=5 aftershock in the next 24h/72h, using
 *     the Reasenberg–Jones model (the form behind USGS operational aftershock forecasts) with its
 *     published *generic* parameters. It is deliberately independent of this simulation's own aftershock
 *     generator (`omoriRate` in realism.ts, tuned to produce only a handful of demo events): the outlook
 *     is what a duty officer would be told from the main shock alone, not a peek at the script.
 *  2. `quakeRainSlopeRisk` — compound earthquake + rainfall slope risk. Shaking cracks and loosens
 *     slopes, so the same rain that a healthy slope shrugs off can bring them down; the rainfall alert
 *     level is therefore lowered while a strong quake is recent. NB: rain does not cause earthquakes —
 *     the realistic compound chain is quake -> rain -> landslide/debris-flow (and river-damming).
 */

const TICKS_PER_SIMULATED_HOUR = 400 / 72;
const TICKS_PER_SIMULATED_DAY = TICKS_PER_SIMULATED_HOUR * 24;

/** Reasenberg & Jones (1989) generic parameters — rate(t, M) = 10^(a + b(Mm - M)) (t + c)^-p per day. */
const RJ = { a: -1.67, b: 0.91, p: 1.08, cDays: 0.05 };

export interface AftershockWindow { hours: number; expected: number; probability: number }
export interface AftershockOutlook {
  minMagnitude: number;
  mainMagnitude: number;
  daysSinceMainShock: number;
  windows: AftershockWindow[];
}

/** Expected number of aftershocks >= `minMag` between `t1` and `t2` days after a main shock of `mainMag`. */
export function expectedAftershocks(mainMag: number, minMag: number, t1Days: number, t2Days: number): number {
  const { a, b, p, cDays } = RJ;
  const productivity = 10 ** (a + b * (mainMag - minMag));
  const integral = ((t1Days + cDays) ** (1 - p) - (t2Days + cDays) ** (1 - p)) / (p - 1);
  return productivity * integral;
}

export function aftershockOutlook(state: SimulationState, minMagnitude = 5, horizonsHours: number[] = [24, 72]): AftershockOutlook | null {
  if (state.hazard !== 'seismic' || !state.mainShock) return null;
  const sinceTicks = state.tick - state.onsetTick;
  if (sinceTicks <= 0) return null;
  const t1 = sinceTicks / TICKS_PER_SIMULATED_DAY;
  const windows = horizonsHours.map((hours) => {
    const expected = expectedAftershocks(state.mainShock!.magnitude, minMagnitude, t1, t1 + hours / 24);
    return { hours, expected, probability: 1 - Math.exp(-expected) };
  });
  return { minMagnitude, mainMagnitude: state.mainShock.magnitude, daysSinceMainShock: t1, windows };
}

export type SlopeRiskLevel = 'low' | 'watch' | 'high' | 'critical';
export interface QuakeRainSlopeRisk {
  level: SlopeRiskLevel;
  /** 72h rainfall as a fraction of the (possibly lowered) alert level; >= 1 means the level is crossed. */
  ratio: number;
  rain24hMm: number;
  rain72hMm: number;
  normalAlertMm: number;
  effectiveAlertMm: number;
  /** True while a strong quake (main shock or an M>=5 aftershock) has weakened the slopes. */
  weakened: boolean;
  /** Share by which the quake lowered the rainfall alert level (0 when not weakened). */
  reductionPct: number;
  /** Nearest districts to the epicentre — where the weakened slopes are. */
  districts: string[];
}

const WEAKENED_FACTOR = 0.6;
const FRESH_STRONG_AFTERSHOCK_FACTOR = 0.5;
const FRESH_AFTERSHOCK_WINDOW_TICKS = 72 * TICKS_PER_SIMULATED_HOUR;

export function quakeRainSlopeRisk(state: SimulationState): QuakeRainSlopeRisk | null {
  if (state.hazard !== 'seismic' || !state.mainShock || !state.rainfall) return null;
  const { last24hMm, last72hMm, alertLevelMm } = state.rainfall;
  const strongMain = state.mainShock.magnitude >= 5;
  const freshStrongAftershock = state.aftershocks.some((a) => a.magnitude >= 5 && state.tick - a.tick <= FRESH_AFTERSHOCK_WINDOW_TICKS);
  const weakened = strongMain || freshStrongAftershock;
  const factor = !weakened ? 1 : freshStrongAftershock ? FRESH_STRONG_AFTERSHOCK_FACTOR : WEAKENED_FACTOR;
  const effectiveAlertMm = Math.round(alertLevelMm * factor);
  const ratio = effectiveAlertMm > 0 ? last72hMm / effectiveAlertMm : 0;
  const level: SlopeRiskLevel = ratio >= 1 ? 'critical' : ratio >= 0.75 ? 'high' : ratio >= 0.5 ? 'watch' : 'low';
  const epicenter = state.mainShock.epicenter;
  const districts = [...state.districts]
    .sort((x, y) => haversineKm(x.center, epicenter) - haversineKm(y.center, epicenter))
    .slice(0, 3)
    .map((d) => d.name);
  return {
    level, ratio, rain24hMm: last24hMm, rain72hMm: last72hMm, normalAlertMm: alertLevelMm, effectiveAlertMm,
    weakened, reductionPct: Math.round((1 - factor) * 100), districts,
  };
}

export function pct(probability: number): number {
  return Math.round(probability * 100);
}
