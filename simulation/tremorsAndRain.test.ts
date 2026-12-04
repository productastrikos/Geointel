import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
// Test-only exception, same as the other simulation tests: fixtures live under server/seed/.
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import type { SimulationEventRecord, SimulationState } from './types.js';

function run(hazard: HazardMode, seed: string, ticks: number) {
  let state: SimulationState = createInitialState(hazard, fixtures[hazard], seed);
  const events: SimulationEventRecord[] = [];
  for (let t = 0; t < ticks; t++) {
    const r = advanceTick(state);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

describe('earthquake tremors', () => {
  it('keep arriving after the main shock, each with its own plain sentence, without touching the aftershock count', () => {
    const { state, events } = run('seismic', 'tremor-seed', 1500);
    const tremors = events.filter((e) => e.kind === 'tremor');
    expect(tremors.length).toBeGreaterThan(10);
    expect(state.tremors?.length).toBe(tremors.length);
    for (const e of tremors) {
      expect(typeof e.data.message).toBe('string');
      expect(e.data.magnitude as number).toBeLessThan(5); // tremors are small; M5+ stays an aftershock
    }
    // Tremors are a separate list — they never inflate the aftershock KPIs.
    expect(state.aftershocks.length).toBeLessThan(tremors.length);
  });

  it('a felt tremor says what to do, and raises an alert', () => {
    const { state, events } = run('seismic', 'tremor-seed', 3000);
    const felt = events.filter((e) => e.kind === 'tremor' && (e.data.magnitude as number) >= 3.8);
    expect(felt.length).toBeGreaterThan(0);
    expect(felt[0].data.message as string).toContain('What to do');
    expect(state.alerts.some((a) => a.rule === 'felt_tremor')).toBe(true);
  });

  it('only seismic has tremors', () => {
    for (const h of ['flood', 'cyclone', 'landslide'] as HazardMode[]) {
      const { state, events } = run(h, 'tremor-seed', 400);
      expect(state.tremors).toBeUndefined();
      expect(events.some((e) => e.kind === 'tremor')).toBe(false);
    }
  });
});

describe('rainfall threshold', () => {
  it('landslide: crossing the limit fires one event that blocks a road and says what to do', () => {
    const { state, events } = run('landslide', 'rain-seed', 400);
    const crossed = events.filter((e) => e.kind === 'rainfall.threshold_crossed');
    expect(crossed).toHaveLength(1);
    expect(crossed[0].data.rain72hMm as number).toBeGreaterThanOrEqual(crossed[0].data.levelMm as number);
    expect(crossed[0].data.message as string).toContain('What to do');
    expect(state.alerts.some((a) => a.rule === 'rain_threshold' && a.summary.includes('What to do'))).toBe(true);
  });

  it('seismic: rain on quake-weakened slopes crosses the lowered limit and fires the same event', () => {
    const { events } = run('seismic', 'rain-seed', 1200);
    expect(events.some((e) => e.kind === 'rainfall.threshold_crossed')).toBe(true);
  });

  it('flood and cyclone have no rainfall limit event', () => {
    for (const h of ['flood', 'cyclone'] as HazardMode[]) {
      expect(run(h, 'rain-seed', 600).events.some((e) => e.kind === 'rainfall.threshold_crossed')).toBe(false);
    }
  });
});
