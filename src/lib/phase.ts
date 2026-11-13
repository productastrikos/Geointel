import { PHASE_TICKS } from '@simulation';
import type { HazardMode } from '@shared';

export type ScenarioPhase = 'warning' | 'impact' | 'peak_response' | 'recovery';

export const PHASE_LABEL: Record<ScenarioPhase, string> = {
  warning: 'Warning', impact: 'Impact', peak_response: 'Peak response', recovery: 'Recovery',
};

/** Mirrors `simulation/realism.ts`'s own `scenarioPhase(state)` exactly (same `PHASE_TICKS`
 * thresholds), just taking `tick` directly since the client only has the live tick, not a full
 * `SimulationState` object — one source for "what tick means what phase" either way. */
export function phaseForTick(hazard: HazardMode, tick: number): ScenarioPhase {
  const t = PHASE_TICKS[hazard];
  if (tick < t.impact) return 'warning';
  if (tick < t.peak_response) return 'impact';
  if (tick < t.recovery) return 'peak_response';
  return 'recovery';
}
