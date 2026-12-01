import { describe, it, expect } from 'vitest';
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import { aftershockOutlook, expectedAftershocks, quakeRainSlopeRisk } from './compoundRisk.js';
import { deriveHazardTiles } from './hazardTiles.js';
import { deriveDrillDown } from './drillDowns.js';
import type { SimulationState } from './types.js';

function seismicAt(tick: number, seed = 'compound'): SimulationState {
  let state = createInitialState('seismic', fixtures.seismic, seed);
  for (let i = 0; i < tick; i++) state = advanceTick(state).state;
  return state;
}

describe('aftershock outlook (Reasenberg–Jones)', () => {
  it('a bigger main shock gives a higher chance, and the chance falls as time passes', () => {
    const big = expectedAftershocks(7.0, 5, 0.5, 1.5);
    const small = expectedAftershocks(6.0, 5, 0.5, 1.5);
    expect(big).toBeGreaterThan(small);
    expect(expectedAftershocks(6.8, 5, 0.5, 1.5)).toBeGreaterThan(expectedAftershocks(6.8, 5, 5, 6));
  });

  it('a larger window never has a lower probability than a shorter one', () => {
    const o = aftershockOutlook(seismicAt(120))!;
    expect(o.windows[1].probability).toBeGreaterThanOrEqual(o.windows[0].probability);
    expect(o.windows[0].probability).toBeGreaterThan(0);
    expect(o.windows[0].probability).toBeLessThan(1);
  });

  it('only exists for the seismic hazard', () => {
    let s = createInitialState('flood', fixtures.flood, 'compound-flood');
    for (let i = 0; i < 50; i++) s = advanceTick(s).state;
    expect(aftershockOutlook(s)).toBeNull();
    expect(quakeRainSlopeRisk(s)).toBeNull();
  });
});

describe('quake + rain slope risk', () => {
  it('starts low while it is dry, and rises to critical as the rain band arrives on shaken slopes', () => {
    const dry = quakeRainSlopeRisk(seismicAt(5))!;
    expect(dry.level).toBe('low');
    expect(dry.weakened).toBe(true);
    expect(dry.effectiveAlertMm).toBeLessThan(dry.normalAlertMm);

    let max = 0;
    const order = ['low', 'watch', 'high', 'critical'];
    let state = createInitialState('seismic', fixtures.seismic, 'compound-rise');
    let lastRank = 0;
    for (let i = 0; i < 700; i++) {
      state = advanceTick(state).state;
      const r = quakeRainSlopeRisk(state)!;
      max = Math.max(max, r.ratio);
      // Before any strong aftershock lowers the level further, risk should not fall while rain is still rising.
      if (i < 300 && state.aftershocks.every((a) => a.magnitude < 5)) {
        expect(order.indexOf(r.level)).toBeGreaterThanOrEqual(lastRank);
        lastRank = order.indexOf(r.level);
      }
    }
    expect(max).toBeGreaterThan(1);
  });

  it('the same rain is NOT critical when slopes are not weakened (no strong quake)', () => {
    const s = seismicAt(330);
    const weak = quakeRainSlopeRisk(s)!;
    s.mainShock = { ...s.mainShock!, magnitude: 4.0 };
    s.aftershocks = [];
    const healthy = quakeRainSlopeRisk(s)!;
    expect(healthy.weakened).toBe(false);
    expect(healthy.ratio).toBeLessThan(weak.ratio);
  });
});

describe('forecast alerts and tiles reach the user', () => {
  it('raises both forecast alerts with real, filled-in text during the response', () => {
    const state = seismicAt(300);
    const outlook = state.alerts.find((a) => a.rule === 'aftershock_outlook');
    const slope = state.alerts.find((a) => a.rule === 'quake_rain_slope');
    expect(outlook).toBeTruthy();
    expect(outlook!.summary).toMatch(/\d+% chance/);
    expect(slope).toBeTruthy();
    expect(slope!.summary).toMatch(/quake-lowered alert level/);
  });

  it('adds two forecast tiles, each with a drill-down that has content', () => {
    const state = seismicAt(300);
    const tiles = deriveHazardTiles(state);
    for (const id of ['aftershock_outlook', 'quake_rain_slope']) {
      const t = tiles.find((x) => x.id === id);
      expect(t, id).toBeTruthy();
      const d = deriveDrillDown(state, t!.drillDownKind);
      expect(d, id).toBeTruthy();
      expect(d!.sections[0].rows.length).toBeGreaterThan(0);
    }
  });
});
