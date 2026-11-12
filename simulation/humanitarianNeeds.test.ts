import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import { deriveHumanitarianNeeds, SPHERE_STANDARDS } from './humanitarianNeeds.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];

describe('humanitarian needs (Stage 3): Sphere-standard requirement, stock, gap and status', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: every need row has a non-negative requirement/gap and a formula explaining it`, () => {
      const state = createInitialState(hazard, fixtures[hazard], `needs-${hazard}`);
      const needs = deriveHumanitarianNeeds(state);
      expect(needs.length).toBeGreaterThan(0);
      for (const n of needs) {
        expect(n.requirement).toBeGreaterThanOrEqual(0);
        expect(n.gap).toBeGreaterThanOrEqual(0);
        expect(n.gap).toBeLessThanOrEqual(n.requirement + 1); // +1 for rounding, never exceeds requirement
        expect(n.formula.length).toBeGreaterThan(10);
        expect(['sufficient', 'marginal', 'deficit', 'critical']).toContain(n.status);
      }
    });

    it(`${hazard}: food and water requirements follow the Sphere Handbook formula exactly`, () => {
      const state = createInitialState(hazard, fixtures[hazard], `needs-formula-${hazard}`);
      const needs = deriveHumanitarianNeeds(state);
      const village = state.villages.find((v) => v.population - v.evacuated - v.rescued > 0);
      if (!village) return;
      const population = Math.max(0, village.population - village.evacuated - village.rescued);
      const water = needs.find((n) => n.sector === 'water' && n.locationId === village.id);
      const food = needs.find((n) => n.sector === 'food' && n.locationId === village.id);
      if (water) expect(water.requirement).toBe(Math.round(population * SPHERE_STANDARDS.waterLitresPerPersonPerDay));
      if (food) expect(food.requirement).toBe(Math.round(population * SPHERE_STANDARDS.foodKcalPerPersonPerDay));
    });
  }

  it('every deficit/critical sector gets a real tracked request, resolved once the gap closes', () => {
    let state = createInitialState('flood', fixtures.flood, 'needs-request-flood');
    for (let i = 0; i < 50; i++) state = advanceTick(state).state;

    const needs = deriveHumanitarianNeeds(state);
    const deficits = needs.filter((n) => n.status === 'deficit' || n.status === 'critical');
    for (const n of deficits) {
      const id = `need-${n.sector}-${n.locationId}`;
      const req = state.requests.find((r) => r.id === id);
      expect(req, `no tracked request for ${id}`).toBeTruthy();
      expect(req!.fulfilled).toBe(false);
      expect(req!.agency).toBe(n.responsibleAgency);
    }

    // No stray `need-` requests for sectors that are NOT currently in deficit.
    const deficitIds = new Set(deficits.map((n) => `need-${n.sector}-${n.locationId}`));
    for (const r of state.requests) {
      if (r.id.startsWith('need-') && !r.fulfilled) {
        expect(deficitIds.has(r.id), `${r.id} is tracked as open but its sector is no longer in deficit`).toBe(true);
      }
    }
  });
});
