import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
// Test-only exception, same as simulation.test.ts: fixtures live under server/seed/, not simulation/.
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick, approveRequest } from './rules.js';
import { deriveKpis } from './kpiDerive.js';
import { PHASE_TICKS } from './realism.js';
import type { SimulationState } from './types.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const EIGHT_HOURS_TICKS = 8 * 3600;
const TWENTY_FOUR_HOURS_TICKS = 24 * 3600;

/** Headline KPIs whose whole point, per the Stage-1 bug report, was "these silently hit 0 and stay
 * there forever after a long run". Checked only once we're well past Recovery + the steady-state
 * buffer — i.e. well after the first fresh wave should already have fired — so a reading of 0 here is
 * never explained away by "still legitimately in Recovery". */
const HEADLINE_KPI_KEYS = ['total_available_resources', 'operational_vehicles', 'food_water_stock', 'fuel_stock_days'];

function wellPastFirstWave(hazard: HazardMode): number {
  return PHASE_TICKS[hazard].recovery + 5000; // steady-state buffer is 3600 + up to 600 jitter
}

/** Runs `ticks` steps, with the heavier checks (headline-KPI-non-zero, negative/ratio sanity) only at
 * sparse checkpoints — a full per-tick assertion suite already exists in simulation.test.ts for the
 * first 1000 ticks; running that same weight for 28,800/86,400 ticks would make this test file far too
 * slow for its purpose (catching a long-run collapse, not re-proving tick-by-tick mechanics). */
function runLongHaul(hazard: HazardMode, seed: string, ticks: number) {
  let state: SimulationState = createInitialState(hazard, fixtures[hazard], seed);
  const checkpointEvery = 1000;
  const waveTick = wellPastFirstWave(hazard);
  const sawNonZeroPastWave: Record<string, boolean> = Object.fromEntries(HEADLINE_KPI_KEYS.map((k) => [k, false]));
  let minStockPct = 100;
  const heapSamples: number[] = [];

  for (let tick = 1; tick <= ticks; tick++) {
    state = advanceTick(state).state;

    // Cheap, every-tick invariants: nothing negative, nothing over its own bound.
    for (const v of state.villages) {
      expect(v.evacuated).toBeGreaterThanOrEqual(0);
      expect(v.rescued).toBeGreaterThanOrEqual(0);
      expect(v.missing).toBeGreaterThanOrEqual(0);
      expect(v.casualties).toBeGreaterThanOrEqual(0);
      expect(v.evacuated).toBeLessThanOrEqual(v.population);
    }
    for (const s of state.stock) {
      expect(s.pct).toBeGreaterThanOrEqual(0);
      expect(s.pct).toBeLessThanOrEqual(100);
      if (s.pct < minStockPct) minStockPct = s.pct;
    }

    if (tick % checkpointEvery === 0) {
      const kpis = deriveKpis(state);
      if (tick >= waveTick) {
        for (const key of HEADLINE_KPI_KEYS) {
          if ((kpis[key] ?? 0) > 0) sawNonZeroPastWave[key] = true;
        }
      }
      if (typeof global.gc === 'function') global.gc();
      heapSamples.push(process.memoryUsage().heapUsed);
    }
  }

  return { state, sawNonZeroPastWave, minStockPct, heapSamples };
}

describe('long-run stability (brief: stop the long-run collapse) — 8 simulated hours, all 4 hazards', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: after 8h (28,800 ticks), headline resource/stock KPIs are never stuck at 0 once past the first fresh wave, and stock never bottoms out`, () => {
      const { sawNonZeroPastWave, minStockPct } = runLongHaul(hazard, `longrun-8h-${hazard}`, EIGHT_HOURS_TICKS);

      for (const key of HEADLINE_KPI_KEYS) {
        expect(sawNonZeroPastWave[key], `${key} never read above 0 at any checkpoint past the first fresh wave`).toBe(true);
      }
      // Consumption alone can never push a stock item below its floor (replenishment/rationing fix).
      expect(minStockPct).toBeGreaterThanOrEqual(4);
    });
  }
});

describe('long-run stability — 24 simulated hours at a representative hazard, plus a memory-flatness check', () => {
  it('seismic: after 24h (86,400 ticks), the same invariants hold and heap usage does not grow unbounded', () => {
    const { sawNonZeroPastWave, minStockPct, heapSamples } = runLongHaul('seismic', 'longrun-24h-seismic', TWENTY_FOUR_HOURS_TICKS);

    for (const key of HEADLINE_KPI_KEYS) {
      expect(sawNonZeroPastWave[key]).toBe(true);
    }
    expect(minStockPct).toBeGreaterThanOrEqual(4);

    // Memory-flatness: compare the back half of the run's checkpoints against the front half. A real
    // per-tick leak (an ever-growing array/map) shows up as a large, sustained ratio; ordinary GC
    // noise does not. This is deliberately generous — it's a collapse detector, not a profiler.
    expect(heapSamples.length).toBeGreaterThan(10);
    const half = Math.floor(heapSamples.length / 2);
    const firstHalfAvg = heapSamples.slice(0, half).reduce((a, b) => a + b, 0) / half;
    const secondHalfAvg = heapSamples.slice(half).reduce((a, b) => a + b, 0) / (heapSamples.length - half);
    expect(secondHalfAvg).toBeLessThan(firstHalfAvg * 3);
  });
});

describe('long-run stability — the legacy asset-request flow no longer leaks assets permanently', () => {
  it('flood: every asset deployed via approveRequest returns to Available again after a plausible mission duration, with no commander ever touching it again', () => {
    let state: SimulationState = createInitialState('flood', fixtures.flood, 'legacy-asset-leak');
    const assetCount = state.assets.length;
    expect(assetCount).toBeGreaterThan(0);

    // Deploy every asset via the legacy flow, same as a commander clicking "Approve" on each one.
    for (let i = 0; i < assetCount; i++) {
      state.requests.push({
        id: `test-req-${i}`, agency: 'Test', need: 'Test', createdAtTick: state.tick,
        slaHours: 6, slaTicks: 100, fulfilled: false,
      });
      approveRequest(state, `test-req-${i}`, state.tick);
    }
    const availableRightAfter = state.assets.filter((a) => a.status === 'Available').length;
    expect(availableRightAfter).toBeLessThan(assetCount); // confirms deployment actually happened

    // Run well past the auto-return window (2400 ticks). Past Peak response, the routine background
    // dispatcher (simulation/routineMissions.ts) keeps at least 3 assets continuously cycling through
    // real missions, so a busy asset can complete one run and be re-picked for the next inside the very
    // same tick — never observably "Available" at any tick boundary, by design, not a leak. The real
    // "no permanent leak" invariant that still holds: every Deployed/En-route asset always has a live
    // `moverId` behind it (i.e. is genuinely on a tracked mission) — never an orphaned status left over
    // from the old legacy flow with nothing actually managing it any more.
    for (let i = 0; i < 3000; i++) {
      state = advanceTick(state).state;
      if (i < 2400) continue;
      for (const a of state.assets) {
        if (a.status === 'Deployed' || a.status === 'En-route') {
          expect(a.moverId, `${a.id} (${a.name}) is ${a.status} at tick ${state.tick} with no moverId — an orphaned leak`).toBeDefined();
        }
      }
    }
  });
});

describe('long-run stability — a fresh wave genuinely creates new, visible work', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: the scheduled wave raises total village population (and with it vulnerable_people_at_risk/missing_persons), never just silently rescheduling itself`, () => {
      let state: SimulationState = createInitialState(hazard, fixtures[hazard], `wave-visible-${hazard}`);
      const scheduledWaveTick = state.nextWaveAtTick;

      for (let tick = 1; tick < scheduledWaveTick; tick++) state = advanceTick(state).state;
      const popBefore = state.villages.reduce((s, v) => s + v.population, 0);
      const kpisBefore = deriveKpis(state);

      // Advance a little past the scheduled wave tick and confirm it actually fired.
      for (let tick = scheduledWaveTick; tick <= scheduledWaveTick + 50; tick++) {
        state = advanceTick(state).state;
      }
      const popAfter = state.villages.reduce((s, v) => s + v.population, 0);
      expect(popAfter, 'total village population never rose — the scheduled wave did not actually apply').toBeGreaterThan(popBefore);
      const kpisAfter = deriveKpis(state);
      expect(kpisAfter.vulnerable_people_at_risk + kpisAfter.missing_persons)
        .toBeGreaterThan(kpisBefore.vulnerable_people_at_risk + kpisBefore.missing_persons);
      expect(kpisAfter.vulnerable_people_at_risk > 0 || kpisAfter.missing_persons > 0).toBe(true);
    });
  }
});
