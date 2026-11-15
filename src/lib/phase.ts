import { PHASE_TICKS } from '@simulation';
import type { HazardMode } from '@shared';

export type ScenarioPhase = 'warning' | 'impact' | 'peak_response' | 'recovery';

// Same scale PHASE_TICKS (and every duration/ETA in simulation/rules.ts) uses — deliberately NOT
// istAt's "1 tick = 1 real second" scale. See the comment above istAt in simulation/rules.ts: that
// function's output feeds KpiSnapshot persistence/horizon-window math, and rescaling it there broke
// real KPI correctness, so it was reverted. This is a UI-display-only mirror, used by nothing else.
const TICKS_PER_SIMULATED_HOUR = 400 / 72;
const IST_OFFSET_MS = 5.5 * 3_600_000;

/** The header's displayed scenario clock, kept consistent with `phaseForTick` below so "PHASE:
 * Recovery" is never shown beside a clock that still reads minutes-past-start. Takes `tick` directly
 * (the live value the header already has) rather than a server-sent timestamp — `state.at` (istAt's
 * output) is intentionally not used here, and nothing here feeds back into persistence. Operates on
 * elapsed time since tick 0, not an absolute epoch, so there's no raw-UTC/IST epoch to duplicate here.
 *
 * `day` and the `hh:mm` digits are both floored from the same IST-shifted elapsed time (mirrors
 * `src/lib/format.ts`'s `simDayAndClock`). Computing `day` from raw UTC elapsed ms while computing
 * `hh:mm` via a separate IST `Intl` conversion let the two disagree for ~5.5h around every UTC day
 * boundary, which is what produced flood's Impact-before-Warning quirk. */
export function displaySimClock(tick: number): string {
  const elapsedMs = (tick / TICKS_PER_SIMULATED_HOUR) * 3_600_000;
  const istElapsed = elapsedMs + IST_OFFSET_MS;
  const day = Math.max(0, Math.floor(istElapsed / 86_400_000));
  const msIntoDay = ((istElapsed % 86_400_000) + 86_400_000) % 86_400_000;
  const hh = String(Math.floor(msIntoDay / 3_600_000)).padStart(2, '0');
  const mm = String(Math.floor((msIntoDay % 3_600_000) / 60_000)).padStart(2, '0');
  return `D+${day} ${hh}${mm} IST`;
}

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
