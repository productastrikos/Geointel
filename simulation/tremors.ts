import type { SimulationState } from './types.js';
import { createRng } from './rng.js';
import { omoriRate, sampleGutenbergRichter } from './realism.js';
import { AMBIENT_EVERY_TICKS } from './ambientEvents.js';

type RecordEventFn = (e: { kind: string; entityType: string; entityId?: string; data: Record<string, unknown> }) => void;

/** A tremor at or above this magnitude is strong enough to be felt widely — it raises an alert. */
export const FELT_TREMOR_MAGNITUDE = 3.8;
const TREMOR_HISTORY_MAX = 100;

export const TREMOR_SIMPLE_STEPS = 'Drop, cover, hold on. Stay out of cracked buildings. Keep camps and tents in open ground.';

/**
 * Seismic only: the small tremors that keep rattling an area after a big quake. Far more frequent and
 * much smaller than the M-class aftershocks in `state.aftershocks` (which drive KPIs), so they live in
 * their own list and never move a KPI or the aftershock count. Rolled on the same cadence as the ambient
 * feed (so something shows every few real seconds at any playback speed), more often just after the main
 * shock and settling to a steady trickle. Own per-tick RNG — existing seeded outcomes are unchanged.
 */
export function advanceTremors(state: SimulationState, recordEvent: RecordEventFn): void {
  if (state.hazard !== 'seismic' || !state.tremors || !state.mainShock) return;
  const period = state.ambientEveryTicks ?? AMBIENT_EVERY_TICKS;
  const since = state.tick - state.onsetTick;
  if (since <= 0 || state.tick % period !== Math.floor(period / 2) % period) return;

  const rng = createRng(`${state.seed}:tremor:${state.tick}`);
  const chance = Math.min(0.9, 0.4 + 6 * omoriRate(since));
  if (rng() >= chance) return;

  const magnitude = sampleGutenbergRichter(rng, 2.0, 4.8, 0.8);
  const district = state.districts.length > 0 ? state.districts[Math.floor(rng() * state.districts.length)].name : 'the affected area';
  state.tremors.push({ tick: state.tick, magnitude });
  if (state.tremors.length > TREMOR_HISTORY_MAX) state.tremors.shift();

  const felt = magnitude >= FELT_TREMOR_MAGNITUDE;
  recordEvent({
    kind: 'tremor', entityType: 'Scenario',
    data: {
      magnitude, district,
      message: felt
        ? `M${magnitude.toFixed(1)} tremor felt in ${district}. What to do: ${TREMOR_SIMPLE_STEPS}`
        : `M${magnitude.toFixed(1)} tremor recorded near ${district} — small, no damage expected`,
    },
  });
}
