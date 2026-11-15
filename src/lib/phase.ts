import { PHASE_TICKS } from '@simulation';
import type { HazardMode } from '@shared';

export type ScenarioPhase = 'warning' | 'impact' | 'peak_response' | 'recovery';

// Same scale PHASE_TICKS (and every duration/ETA in simulation/rules.ts) uses — deliberately NOT
// istAt's "1 tick = 1 real second" scale. See the comment above istAt in simulation/rules.ts: that
// function's output feeds KpiSnapshot persistence/horizon-window math, and rescaling it there broke
// real KPI correctness, so it was reverted. This is a UI-display-only mirror, used by nothing else.
const TICKS_PER_SIMULATED_HOUR = 400 / 72;
const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

/** The header's displayed scenario clock, kept consistent with `phaseForTick` below so "PHASE:
 * Recovery" is never shown beside a clock that still reads minutes-past-start. Takes `tick` directly
 * (the live value the header already has) rather than a server-sent timestamp — `state.at` (istAt's
 * output) is intentionally not used here, and nothing here feeds back into persistence. */
export function displaySimClock(tick: number): string {
  const ms = SIM_EPOCH_MS + (tick / TICKS_PER_SIMULATED_HOUR) * 3_600_000;
  const day = Math.max(0, Math.floor((ms - SIM_EPOCH_MS) / 86_400_000));
  const hhmm = new Date(ms)
    .toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })
    .replace(/\D/g, '');
  return `D+${day} ${hhmm} IST`;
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
