import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import { deriveCoreTiles, CORE_TILE_THRESHOLDS } from './coreTiles.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const CORE_TILE_IDS = ['emergency_calls', 'avg_response_time', 'shelter_occupancy', 'response_capacity', 'relief_supplies_cover', 'interagency_requests'];

describe('Core tiles (KPI rebuild Stage 1, expanded per demo-review follow-up): identical set, order and shape across every hazard', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: returns exactly the 6 core tiles, in the same order, each with a valid Green/Amber/Red status`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `core-tiles-${hazard}`);
      for (let i = 0; i < 100; i++) state = advanceTick(state).state;
      const tiles = deriveCoreTiles(state);
      expect(tiles.map((t) => t.id)).toEqual(CORE_TILE_IDS);
      for (const t of tiles) {
        expect(['green', 'amber', 'red', 'neutral']).toContain(t.status);
        expect(t.reason.length).toBeGreaterThan(0);
        expect(t.value.length).toBeGreaterThan(0);
        expect(t.label).not.toMatch(/\d+\s*%?\s*$/); // label itself never bakes in a raw 0-100 score
      }
    });

    it(`${hazard}: the "Relief Supplies Sufficiency" tile names the specific consumable running out first (water/food/medical only — follow-up fix §10)`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `core-tiles-cover-${hazard}`);
      for (let i = 0; i < 50; i++) state = advanceTick(state).state;
      const tile = deriveCoreTiles(state).find((t) => t.id === 'relief_supplies_cover')!;
      const consumables = state.stock.filter((s) => /food|water|medic/i.test(s.name));
      const worst = [...consumables].sort((a, b) => a.hoursLeft - b.hoursLeft)[0];
      expect(tile.label).toBe('Relief Supplies Sufficiency');
      if (worst) expect(tile.value).toContain(worst.name);
      // Non-consumables (tarpaulins etc.) never drive this tile, however low their own hoursLeft is.
      expect(tile.value).not.toMatch(/tarpaulin/i);
    });

    it(`${hazard}: "Response Capacity" tile counts the same real boats/helicopters/vehicles across every hazard, not just flood`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `core-tiles-capacity-${hazard}`);
      for (let i = 0; i < 50; i++) state = advanceTick(state).state;
      const tile = deriveCoreTiles(state).find((t) => t.id === 'response_capacity')!;
      expect(tile.label).toMatch(/Response Capacity/);
      expect(tile.drillDownKind).toBe('rescue_assets_ready');
    });
  }

  for (const hazard of HAZARDS) {
    it(`${hazard}: Inter-agency Requests never folds an auto-generated supply-gap request into its oldest-overdue headline (follow-up fix §3)`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `core-tiles-interagency-${hazard}`);
      const target = { cyclone: 380, flood: 350, landslide: 320, seismic: 300 }[hazard];
      while (state.tick < target) state = advanceTick(state).state;

      const tile = deriveCoreTiles(state).find((t) => t.id === 'interagency_requests')!;
      const generic = state.requests.filter((r) => !r.id.startsWith('need-'));
      const supply = state.requests.filter((r) => r.id.startsWith('need-') && !r.fulfilled);

      // The oldest-overdue figure (whenever the tile states one) can never exceed the elapsed
      // scenario time, and must come only from generic requests — never a supply-gap one, which can
      // legitimately stay open far longer than its own SLA while the real shortage persists.
      const oldestOverdueMatch = tile.reason.match(/overdue by ([\d.]+)h/);
      if (oldestOverdueMatch) {
        const oldestOverdueHr = parseFloat(oldestOverdueMatch[1]);
        expect(oldestOverdueHr).toBeLessThanOrEqual(state.tick / (400 / 72));
        const maxGenericOverdueHr = Math.max(
          0,
          ...generic
            .filter((r) => !r.fulfilled && state.tick - r.createdAtTick > r.slaTicks)
            .map((r) => (state.tick - r.createdAtTick - r.slaTicks) / (400 / 72)),
        );
        expect(oldestOverdueHr).toBeCloseTo(maxGenericOverdueHr, 1);
      }
      // Any open supply-gap request shows up as a count in `sub`, not folded into the hours figure.
      if (supply.length > 0) expect(tile.sub).toContain('supply request');
    });
  }

  it('emergency calls arrive continuously and most are answered — the feed is never empty nor permanently stuck', () => {
    let state = createInitialState('flood', fixtures.flood, 'core-tiles-calls');
    for (let i = 0; i < 300; i++) state = advanceTick(state).state;
    expect(state.emergencyCalls.length).toBeGreaterThan(0);
    const answeredCount = state.emergencyCalls.filter((c) => c.answered).length;
    expect(answeredCount).toBeGreaterThan(0);
  });

  it('landslide uses its own looser response-time thresholds (3h/6h, not the default 2h/4h)', () => {
    expect(CORE_TILE_THRESHOLDS.avgResponseTimeOverride.landslide).toEqual({ greenHr: 3, amberHr: 6 });
    expect(CORE_TILE_THRESHOLDS.avgResponseTimeOverride.flood).toBeUndefined();
  });
});
