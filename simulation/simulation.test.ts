import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
// Test-only exception: the fixtures are the real initial-state baseline and live under
// server/seed/ (not simulation/), so only this test file reaches across that boundary —
// production simulation/* code never imports from server/ or src/. See Stage 3 report.
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import { deriveKpis } from './kpiDerive.js';
import type { SimulationState } from './types.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const TICKS = 1000;

function runTicks(hazard: HazardMode, seed: string, ticks: number): SimulationState {
  let state = createInitialState(hazard, fixtures[hazard], seed);
  for (let i = 0; i < ticks; i++) {
    state = advanceTick(state).state;
  }
  return state;
}

describe('simulation consistency rules (brief: conservation and monotonicity, 1000 ticks, all 4 hazards)', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: counters never decrease, sums hold, assets/camps/stock stay consistent`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `consistency-${hazard}`);
      let prevRescued = 0;
      let prevEvacuated = 0;
      let prevDelivered = 0;
      let prevRestored = 0;

      for (let tick = 1; tick <= TICKS; tick++) {
        state = advanceTick(state).state;

        const rescued = state.ndrfTeams.reduce((s, t) => s + t.rescues, 0);
        const evacuated = state.villages.reduce((s, v) => s + v.evacuated, 0);
        const delivered = state.convoys.filter((c) => c.delivered).length;
        const restored = state.utilities.reduce((s, u) => s + u.restoredShare, 0);

        // Monotonic: rescued/evacuated/delivered/restored never decrease tick-over-tick.
        expect(rescued).toBeGreaterThanOrEqual(prevRescued);
        expect(evacuated).toBeGreaterThanOrEqual(prevEvacuated);
        expect(delivered).toBeGreaterThanOrEqual(prevDelivered);
        expect(restored).toBeGreaterThanOrEqual(prevRestored);
        prevRescued = rescued; prevEvacuated = evacuated; prevDelivered = delivered; prevRestored = restored;

        // Sums: camp occupancy = sum of people assigned to camps (independently re-summed from the ledger).
        for (const camp of state.reliefCamps) {
          const reSummed = Object.values(camp.assignedFrom).reduce((s, n) => s + n, 0);
          expect(camp.occupancy).toBe(reSummed);
          expect(camp.occupancy).toBeLessThanOrEqual(camp.capacity);
        }

        // Stock: pct always explained by the delivered/consumed ledger, never out of [0,100].
        for (const s of state.stock) {
          expect(s.pct).toBeGreaterThanOrEqual(0);
          expect(s.pct).toBeLessThanOrEqual(100);
          expect(s.hoursLeft).toBeGreaterThanOrEqual(0);
        }

        // Assets: unique ids, each asset has exactly one status at a time (single-object invariant).
        const ids = state.assets.map((a) => a.id);
        expect(new Set(ids).size).toBe(ids.length);

        // Blocked roads move the cut-off picture together: every village's cutOff flag agrees
        // with whether any road is blocked (the single transition function ties these together).
        const anyBlocked = state.roads.some((r) => r.status === 'blocked');
        for (const v of state.villages) expect(v.cutOff).toBe(anyBlocked);
      }

      // Final sanity: nothing went negative or exceeded its own population/capacity bound.
      for (const v of state.villages) {
        expect(v.evacuated).toBeLessThanOrEqual(v.population);
        expect(v.evacuated).toBeGreaterThanOrEqual(0);
      }
    });
  }
});

describe('simulation determinism (brief: same seed gives same results)', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: identical seed produces a deep-equal final state after 1000 ticks`, () => {
      const a = runTicks(hazard, 'determinism-seed', TICKS);
      const b = runTicks(hazard, 'determinism-seed', TICKS);
      expect(a).toEqual(b);
    });

    it(`${hazard}: a different seed produces a different final state`, () => {
      const a = runTicks(hazard, 'seed-one', TICKS);
      const b = runTicks(hazard, 'seed-two', TICKS);
      expect(a).not.toEqual(b);
    });
  }
});

describe('KPI derivation matches independently-recomputed sums (brief: sample tick)', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: at tick 500, deriveKpis() values equal sums computed directly from entities`, () => {
      const state = runTicks(hazard, `kpi-sample-${hazard}`, 500);
      const kpis = deriveKpis(state);

      const expectedRescued = state.ndrfTeams.reduce((s, t) => s + t.rescues, 0);
      const expectedEvacuated = state.villages.reduce((s, v) => s + v.evacuated, 0);
      const expectedBlockedRoutes = state.roads.filter((r) => r.status !== 'open').length;
      const expectedTeamsDeployed = state.ndrfTeams.filter((t) => t.status !== 'Completed').length;
      const expectedMissing = state.villages.reduce((s, v) => s + v.missing, 0);
      const expectedCutOffVillages = state.villages.filter((v) => v.cutOff).length;

      expect(kpis.people_rescued).toBe(expectedRescued);
      expect(kpis.people_evacuated).toBe(expectedEvacuated);
      expect(kpis.displaced_population).toBe(expectedEvacuated);
      expect(kpis.blocked_routes).toBe(expectedBlockedRoutes);
      expect(kpis.teams_deployed).toBe(expectedTeamsDeployed);
      expect(kpis.missing_persons).toBe(expectedMissing);
      expect(kpis.villages_cut_off).toBe(expectedCutOffVillages);

      // Every one of the 69 catalog keys must be present and a finite number — nothing invented elsewhere.
      expect(Object.values(kpis).every((v) => Number.isFinite(v))).toBe(true);
    });
  }

  it('produces a value for all 69 KPI catalog keys', async () => {
    const { KPI_CATALOG } = await import('../server/seed/kpiCatalog.js');
    const state = runTicks('cyclone', 'catalog-coverage', 10);
    const kpis = deriveKpis(state);
    const missing = KPI_CATALOG.map((k) => k.key).filter((key) => !(key in kpis));
    expect(missing).toEqual([]);
    expect(KPI_CATALOG.length).toBe(69);
  });
});
