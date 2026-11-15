import { describe, it, expect } from 'vitest';
import { PHASE_TICKS } from '@simulation';
import type { HazardMode } from '@shared';
import { displaySimClock, phaseForTick, PHASE_LABEL, type ScenarioPhase } from './phase';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];

function toMinutes(label: string): number {
  const m = /^D\+(\d+) (\d{2})(\d{2}) IST$/.exec(label);
  if (!m) throw new Error(`unexpected format: ${label}`);
  return Number(m[1]) * 1440 + Number(m[2]) * 60 + Number(m[3]);
}

/** The bug this guards against: the header could show e.g. "PHASE: Recovery" beside a clock that
 * read earlier than it did at "PHASE: Warning" — not just "too soon" (the original, already-fixed
 * istAt/PHASE_TICKS scale mismatch) but genuinely regressing, because `day` and `hh:mm` used to be
 * floored from two different UTC/IST reference frames (see format.test.ts's matching guard). */
describe('displaySimClock never regresses across a hazard\'s own phase boundaries', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: Warning -> Impact -> Peak response -> Recovery ticks produce non-decreasing displayed time`, () => {
      const t = PHASE_TICKS[hazard];
      const checkpoints = [0, t.impact, t.peak_response, t.recovery, t.recovery + 100];
      let prevMinutes = -Infinity;
      let prevPhaseRank = -1;
      const rank: Record<ScenarioPhase, number> = { warning: 0, impact: 1, peak_response: 2, recovery: 3 };
      for (const tick of checkpoints) {
        const minutes = toMinutes(displaySimClock(tick));
        expect(minutes, `${hazard} @ tick ${tick}`).toBeGreaterThanOrEqual(prevMinutes);
        prevMinutes = minutes;

        const phase = phaseForTick(hazard, tick);
        const thisRank = rank[phase];
        expect(thisRank, `${hazard} @ tick ${tick}: phase ${PHASE_LABEL[phase]}`).toBeGreaterThanOrEqual(prevPhaseRank);
        prevPhaseRank = thisRank;
      }
    });

    it(`${hazard}: a dense sweep from tick 0 to past Recovery never regresses`, () => {
      const t = PHASE_TICKS[hazard];
      let prev = -Infinity;
      for (let tick = 0; tick <= t.recovery + 500; tick += 7) {
        const minutes = toMinutes(displaySimClock(tick));
        expect(minutes, `${hazard} @ tick ${tick}`).toBeGreaterThanOrEqual(prev);
        prev = minutes;
      }
    });
  }
});
