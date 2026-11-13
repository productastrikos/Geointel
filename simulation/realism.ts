import type { LatLng, HazardMode } from '@shared';
import { createRng, type Rng } from './rng.js';
import { haversineKm } from './geo.js';
import type { SimulationState } from './types.js';

export type ScenarioPhase = 'warning' | 'impact' | 'peak_response' | 'recovery';
/** Each hazard's own scripted timeline's key inflection ticks — shared by the server engine (phase
 * jump + the default boot phase) and this module's own data-sanity tests, so there's exactly one
 * definition of "what tick is Peak response" per hazard. Seismic has no real "warning" phase (an
 * earthquake strikes without notice), so it maps to the same tick as "impact". */
export const PHASE_TICKS: Record<HazardMode, Record<ScenarioPhase, number>> = {
  cyclone: { warning: 20, impact: 180, peak_response: 380, recovery: 780 },
  flood: { warning: 30, impact: 120, peak_response: 350, recovery: 700 },
  landslide: { warning: 40, impact: 100, peak_response: 320, recovery: 700 },
  seismic: { warning: 0, impact: 0, peak_response: 300, recovery: 750 },
};
export const DEFAULT_BOOT_PHASE: ScenarioPhase = 'peak_response';

/** The scenario's own current phase, purely a function of `state.tick` against that hazard's own
 * `PHASE_TICKS` — one source for "what phase are we in" so task/mission wording (brief: no "rescue"
 * language before Impact) and the header's phase label never disagree with each other or with
 * "Jump to phase". */
export function scenarioPhase(state: SimulationState): ScenarioPhase {
  const t = PHASE_TICKS[state.hazard];
  if (state.tick < t.impact) return 'warning';
  if (state.tick < t.peak_response) return 'impact';
  if (state.tick < t.recovery) return 'peak_response';
  return 'recovery';
}

/** The scripted timeline ends at Recovery; from there the scenario holds a believable "steady state"
 * for this long before its first fresh wave of activity (a second rain band, a new aftershock, a
 * fresh slide) — long enough an operator clearly sees the resolved state, short enough an unattended
 * multi-hour demo never reads as dead. Subsequent waves repeat every `WAVE_INTERVAL_TICKS`, each with
 * up to `WAVE_JITTER_TICKS` of jitter so the cycle doesn't look mechanically regular. */
export const STEADY_STATE_BUFFER_TICKS = 3600;
export const WAVE_INTERVAL_TICKS = 7200;
export const WAVE_JITTER_TICKS = 600;

/** A smooth 0..1 bump centred on `peakTick`, the shape every "rises to a peak then decays" curve in
 * this module is built from (rainfall intensity, wind speed, aftershock-independent decay envelopes). */
export function gaussianBump(tick: number, peakTick: number, width: number): number {
  return Math.exp(-(((tick - peakTick) / width) ** 2));
}

/** Cyclone's own wind-speed curve — ambient breeze rising to a peak at landfall then decaying — the
 * one function every wind-dependent calculation (utility outage depth, port/fleet safety thresholds,
 * the Storm header tile, category) reads, so none of them can ever disagree about how windy it is
 * right now. 60 km/h ambient pre-system, up to ~160 km/h sustained at landfall for a severe cyclone. */
export function cycloneWindSpeedKmh(tick: number, landfallTick: number): number {
  return 60 + 100 * gaussianBump(tick, landfallTick, 70);
}

/** Moves `current` a fixed fraction of the way toward `target` — the one "smooth pursuit" primitive
 * behind every lagged curve (river level chasing rainfall, utilities chasing full restoration), so
 * nothing ever jumps instantly even when its target does. */
export function chase(current: number, target: number, alpha: number): number {
  return current + (target - current) * alpha;
}

/** A stable per-district multiplier in [0.82, 1.18], seeded so it's identical every run with the same
 * seed but different district-to-district — the brief's "per-district variation". */
export function districtFactor(seed: string, districtName: string): number {
  const rng = createRng(`districtFactor:${seed}:${districtName}`);
  return 0.82 + rng() * 0.36;
}

/** Small deterministic ±amplitude sinusoidal modulation keyed to a 24-"hour" tick cycle (compressed:
 * one simulated day = 1440 ticks here, matching the 1-tick-per-second / 1-minute-per-tick-of-history
 * convention elsewhere) — the brief's "daily rhythm", layered on top of the real driving curves. */
export function dailyRhythm(tick: number, amplitude: number): number {
  return Math.sin((tick / 1440) * 2 * Math.PI) * amplitude;
}

/** Nearest district to `pos` by real distance (not name-matching) — reused by every per-district
 * dynamic so villages/camps/sensors all agree on which district they belong to. */
export function nearestDistrictFactor(state: SimulationState, pos: LatLng): number {
  if (state.districts.length === 0) return 1;
  let best = state.districts[0];
  let bestD = haversineKm(pos, best.center);
  for (const d of state.districts.slice(1)) {
    const dist = haversineKm(pos, d.center);
    if (dist < bestD) { best = d; bestD = dist; }
  }
  return districtFactor(state.seed, best.name);
}

/** Logistic (S-curve) progress in [0,1] for `tick` between `start` and `end` — every "ramps up then
 * levels off" dynamic (pre-landfall evacuation, fishermen accounted for) uses this, not a single jump. */
export function logisticProgress(tick: number, start: number, end: number, steepness = 8): number {
  if (end <= start) return tick >= end ? 1 : 0;
  const x = (tick - start) / (end - start); // 0..1 linear progress
  const shifted = (x - 0.5) * steepness;
  return 1 / (1 + Math.exp(-shifted));
}

/** Omori-law aftershock rate (events per tick) — `t` ticks after the main shock, decaying as
 * `K / (t + c)^p`. Standard seismology form; `K`/`c`/`p` are tuned so a ~900-tick scenario produces a
 * plausible handful-to-dozen aftershocks, not hundreds. */
export function omoriRate(ticksSinceOnset: number, K = 0.35, c = 8, p = 1.05): number {
  if (ticksSinceOnset <= 0) return 0;
  return K / (ticksSinceOnset + c) ** p;
}

/** Gutenberg-Richter magnitude sample: M = Mmin - log10(U)/b, the standard inverse-CDF sampler for an
 * exponential magnitude-frequency distribution, capped so this demo never rolls an absurd M9 aftershock. */
export function sampleGutenbergRichter(rng: Rng, mMin = 2.5, mMax = 6.8, bValue = 1.0): number {
  const u = Math.max(1e-6, rng());
  const m = mMin - Math.log10(u) / bValue;
  return Math.min(mMax, Math.round(m * 10) / 10);
}

/** Search-and-rescue success falls off over the first ~72-real-hours-equivalent "golden window"
 * (here compressed onto this scenario's own ~900-tick timeline) — a multiplier applied to any
 * seismic rescue wave's planned count, in rules.ts and events.ts alike. */
export function seismicRescueEfficacy(tick: number, onsetTick: number): number {
  return Math.max(0.2, Math.exp(-(tick - onsetTick) / 400));
}
