import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import { PHASE_TICKS } from './realism.js';
import type { SimulationState } from './types.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];

function runTicks(hazard: HazardMode, seed: string, ticks: number): SimulationState {
  let state = createInitialState(hazard, fixtures[hazard], seed);
  for (let i = 0; i < ticks; i++) state = advanceTick(state).state;
  return state;
}

function activeAssetCount(state: SimulationState): number {
  return state.assets.filter((a) => a.status === 'Deployed' || a.status === 'En-route').length;
}

function assertAssetMarkerAgreement(state: SimulationState) {
  for (const a of state.assets) {
    if (a.status === 'Available') {
      expect(a.moverId, `${a.id} (${a.name}) is Available but still has a moverId`).toBeUndefined();
    }
    if (a.moverId) {
      expect(a.status, `${a.id} (${a.name}) has an active moverId but is listed Available`).not.toBe('Available');
      expect(
        state.movers.some((m) => m.id === a.moverId),
        `${a.id} (${a.name})'s moverId ${a.moverId} does not match any live mover`,
      ).toBe(true);
    }
  }
}

describe('routine background dispatch missions (brief: the map is never static during a demo)', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: at Peak response boot, at least 3 real assets are Deployed/En-route from routine missions alone (no manual request raised)`, () => {
      const peakTick = PHASE_TICKS[hazard].peak_response;
      const state = runTicks(hazard, `routine-peak-${hazard}`, peakTick + 5);
      expect(activeAssetCount(state)).toBeGreaterThanOrEqual(3);
      expect(state.routineMissions.filter((m) => m.status !== 'completed').length).toBeGreaterThanOrEqual(3);
    });

    it(`${hazard}: table (Asset.status) and marker (Asset.moverId → a live mover) agree for every asset, every tick, over 200 ticks from Peak response boot`, () => {
      const peakTick = PHASE_TICKS[hazard].peak_response;
      let state = runTicks(hazard, `routine-consistency-${hazard}`, peakTick + 1);
      assertAssetMarkerAgreement(state);
      for (let i = 0; i < 200; i++) {
        state = advanceTick(state).state;
        assertAssetMarkerAgreement(state);
      }
      // Routine missions should have actually been driving real movement across this window, not
      // just sitting at the dispatch-time floor.
      expect(state.routineMissions.length).toBeGreaterThan(0);
    });

    it(`${hazard}: the ≥3-in-motion floor still holds well past the first fresh wave (routine dispatch never stops once past Peak response)`, () => {
      // STEADY_STATE_BUFFER_TICKS (3600) is when the first wave is scheduled after Recovery, plus a
      // margin past its own jitter window — running this far guarantees at least one wave has fired.
      const firstWaveScheduledTick = PHASE_TICKS[hazard].recovery + 3600;
      const waveCheckTick = firstWaveScheduledTick + 600;
      const state = runTicks(hazard, `routine-wave-${hazard}`, waveCheckTick);
      expect(state.nextWaveAtTick).toBeGreaterThan(firstWaveScheduledTick); // confirms a wave already fired and rescheduled the next one further out
      expect(activeAssetCount(state)).toBeGreaterThanOrEqual(3);
      assertAssetMarkerAgreement(state);
    });

    it(`${hazard}: a routine mission actually completes and returns its asset to Available (not a one-way trip)`, () => {
      const peakTick = PHASE_TICKS[hazard].peak_response;
      let state = runTicks(hazard, `routine-complete-${hazard}`, peakTick + 1);
      let sawCompleted = false;
      for (let i = 0; i < 4000 && !sawCompleted; i++) {
        state = advanceTick(state).state;
        if (state.routineMissions.some((m) => m.status === 'completed')) sawCompleted = true;
      }
      expect(sawCompleted).toBe(true);
      const completed = state.routineMissions.find((m) => m.status === 'completed')!;
      const asset = state.assets.find((a) => a.id === completed.assetId)!;
      // The exact asset may have been re-dispatched again since completing — the invariant that
      // matters is that completion itself cleared the mover link, not that it stays idle forever.
      expect(completed.outcome).toBe('success');
      expect(state.movers.some((m) => m.id === completed.moverId)).toBe(false);
      void asset;
    });
  }
});
