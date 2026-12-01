import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
// Test-only exception, same as the other simulation tests: fixtures live under server/seed/.
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import { AMBIENT_EVERY_TICKS } from './ambientEvents.js';
import { buildAreaBrief } from './areaBrief.js';
import { PHASE_TICKS, STEADY_STATE_BUFFER_TICKS } from './realism.js';
import type { SimulationState } from './types.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];

describe('ambient events — something is always happening', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: no stretch longer than ${AMBIENT_EVERY_TICKS} ticks without an event, through Recovery and Steady state; every ambient event carries its own sentence`, () => {
      let state: SimulationState = createInitialState(hazard, fixtures[hazard], `ambient-${hazard}`);
      const end = PHASE_TICKS[hazard].recovery + STEADY_STATE_BUFFER_TICKS - 1; // deliberately inside the quiet buffer
      let last = 0;
      let maxGap = 0;
      let ambient = 0;
      for (let t = 1; t <= end; t++) {
        const r = advanceTick(state);
        state = r.state;
        for (const e of r.events) {
          if (e.kind.startsWith('ambient.')) {
            ambient += 1;
            expect(typeof e.data.message).toBe('string');
            expect((e.data.message as string).length).toBeGreaterThan(10);
          }
        }
        if (r.events.length > 0) { maxGap = Math.max(maxGap, t - last); last = t; }
      }
      expect(ambient).toBeGreaterThan(100);
      expect(maxGap).toBeLessThanOrEqual(AMBIENT_EVERY_TICKS);
    });
  }

  it('ambient events keep the engine deterministic (own RNG, same seed gives a deep-equal state)', () => {
    // Determinism guard — ambient events use their own RNG, so two runs of one seed stay deep-equal.
    const run = () => {
      let s = createInitialState('flood', fixtures.flood, 'ambient-determinism');
      for (let t = 0; t < 600; t++) s = advanceTick(s).state;
      return s;
    };
    expect(run()).toEqual(run());
  });

  it('a place timeline fills in: a road polled by ambient patrol reports is never "no recorded events"', () => {
    let state: SimulationState = createInitialState('seismic', fixtures.seismic, 'ambient-timeline');
    for (let t = 0; t < 4000; t++) state = advanceTick(state).state;
    const withEvents = state.roads.filter((r) => (buildAreaBrief(state, 'road', r.id)?.timeline.length ?? 0) > 0);
    expect(withEvents.length).toBeGreaterThan(0);
  });
});
