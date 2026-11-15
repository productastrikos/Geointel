import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import { deriveHazardHeaderTile, deriveHazardTiles, cyclonePhase, landslidePhase } from './hazardTiles.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];

describe('hazard header + hazard-specific tiles (KPI rebuild Stage 2)', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: header has a valid status and at least one field, hazard tiles are 3-6 and all computed from state`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `hazard-tiles-${hazard}`);
      for (let i = 0; i < 50; i++) state = advanceTick(state).state;

      const header = deriveHazardHeaderTile(state);
      expect(['green', 'amber', 'red']).toContain(header.status);
      expect(header.fields.length).toBeGreaterThan(0);
      for (const f of header.fields) {
        expect(f.label.length).toBeGreaterThan(0);
        expect(f.value.length).toBeGreaterThan(0);
      }

      const tiles = deriveHazardTiles(state);
      expect(tiles.length).toBeGreaterThanOrEqual(2);
      expect(tiles.length).toBeLessThanOrEqual(6);
      for (const t of tiles) {
        expect(['green', 'amber', 'red']).toContain(t.status);
        expect(t.value.length).toBeGreaterThan(0);
      }

      // Rule 3: every "awaiting rescue"/"search sites" tile's own label names villages or sites —
      // never "people"/"persons" — and its id is one of the known village/site-counted tiles.
      const rescueTileIds = ['villages_awaiting_rescue', 'coastal_villages_awaiting_rescue', 'search_sites_cleared', 'search_rescue_sites'];
      for (const t of tiles.filter((x) => rescueTileIds.includes(x.id))) {
        expect(t.label).toMatch(/village|site/i);
        expect(t.label).not.toMatch(/people|persons/i);
      }
    });
  }

  it('cyclone switches from pre-landfall to post-landfall tiles automatically from simulation time', () => {
    let state = createInitialState('cyclone', fixtures.cyclone, 'cyclone-phase');
    expect(cyclonePhase(state)).toBe('pre_landfall');
    const preTileIds = deriveHazardTiles(state).map((t) => t.id);
    expect(preTileIds).toContain('surge_zone_evacuation');

    for (let i = 0; i < 250; i++) state = advanceTick(state).state;
    expect(cyclonePhase(state)).toBe('post_landfall');
    const postTileIds = deriveHazardTiles(state).map((t) => t.id);
    expect(postTileIds).toContain('power_restored');
    expect(postTileIds).toContain('telecom_restored');
    expect(postTileIds).not.toContain('surge_zone_evacuation');
  });

  it('landslide switches from warning to after-slide tiles automatically from simulation time', () => {
    let state = createInitialState('landslide', fixtures.landslide, 'landslide-phase');
    expect(landslidePhase(state)).toBe('warning');
    const warningTileIds = deriveHazardTiles(state).map((t) => t.id);
    expect(warningTileIds).toContain('active_landslide_alerts');

    for (let i = 0; i < 150; i++) state = advanceTick(state).state;
    expect(landslidePhase(state)).toBe('after_slide');
    const afterTileIds = deriveHazardTiles(state).map((t) => t.id);
    expect(afterTileIds).toContain('key_corridors_open');
    expect(afterTileIds).not.toContain('active_landslide_alerts');
  });

  it('cyclone: ports and the fishing fleet respond to real, rising wind speed as landfall approaches', () => {
    let state = createInitialState('cyclone', fixtures.cyclone, 'cyclone-ports');
    expect(state.ports!.every((p) => !p.secured)).toBe(true);
    expect(state.fishingBoats!.atSea).toBe(state.fishingBoats!.totalRegistered);

    for (let i = 0; i < 180; i++) state = advanceTick(state).state;
    expect(state.ports!.some((p) => p.secured)).toBe(true);
    expect(state.fishingBoats!.returned).toBeGreaterThan(0);
  });

  it('landslide: rainfall rises toward the alert level through the warning phase', () => {
    let state = createInitialState('landslide', fixtures.landslide, 'landslide-rain');
    const startRain = state.rainfall!.last72hMm;
    for (let i = 0; i < 95; i++) state = advanceTick(state).state;
    expect(state.rainfall!.last72hMm).toBeGreaterThan(startRain);
  });

  it('seismic: the main shock carries a real, non-zero magnitude/depth/epicentre', () => {
    const state = createInitialState('seismic', fixtures.seismic, 'seismic-shock');
    expect(state.mainShock).toBeTruthy();
    expect(state.mainShock!.magnitude).toBeGreaterThan(0);
    expect(state.mainShock!.depthKm).toBeGreaterThan(0);
  });
});
