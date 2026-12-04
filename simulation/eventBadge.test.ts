import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
// Test-only exception, same as the other simulation tests: fixtures live under server/seed/.
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import { deriveHazardHeaderTile } from './hazardTiles.js';
import { PHASE_TICKS, STEADY_STATE_BUFFER_TICKS } from './realism.js';
import type { SimulationState } from './types.js';

function at(hazard: HazardMode, ticks: number): SimulationState {
  let s = createInitialState(hazard, fixtures[hazard], `badge-${hazard}`);
  for (let t = 0; t < ticks; t++) s = advanceTick(s).state;
  return s;
}

describe('map event badge', () => {
  it('seismic: M6.8 main shock is a red, blinking badge with magnitude and depth', () => {
    const b = deriveHazardHeaderTile(at('seismic', 50)).badge!;
    expect(b.text).toBe('Seismic activity · M6.8 · Depth 10km');
    expect(b).toMatchObject({ tone: 'red', blink: true });
  });

  it('seismic: below M5 is blue and does not blink; M5-5.9 is amber', () => {
    const s = at('seismic', 50);
    s.mainShock!.magnitude = 4.2;
    expect(deriveHazardHeaderTile(s).badge).toMatchObject({ tone: 'blue', blink: false });
    s.mainShock!.magnitude = 5.4;
    expect(deriveHazardHeaderTile(s).badge).toMatchObject({ tone: 'amber', blink: false });
  });

  it('flood: blue under 75%, amber 75-99%, red + "danger level crossed" at or over the limit', () => {
    const s = at('flood', 10);
    const rl = s.riverLevel!;
    rl.current = rl.dangerMark * 0.5;
    expect(deriveHazardHeaderTile(s).badge).toMatchObject({ tone: 'blue', blink: false });
    rl.current = rl.dangerMark * 0.84;
    expect(deriveHazardHeaderTile(s).badge).toMatchObject({ tone: 'amber', blink: false });
    rl.current = rl.dangerMark * 1.2;
    const red = deriveHazardHeaderTile(s).badge!;
    expect(red).toMatchObject({ tone: 'red', blink: true });
    expect(red.text).toContain('danger level crossed');
  });

  it('cyclone: wind picks the category — amber for Cat 1-2 at landfall, blue below Cat 1', () => {
    const landfall = deriveHazardHeaderTile(at('cyclone', 180)).badge!;
    expect(landfall.text).toMatch(/Cat 2 · Winds 160km\/h/);
    expect(landfall.tone).toBe('amber');
    expect(deriveHazardHeaderTile(at('cyclone', 5)).badge!.tone).toBe('blue');
  });

  it('landslide: amber from 75% of the rainfall limit, red + blinking when crossed', () => {
    const s = at('landslide', 5);
    s.rainfall!.last72hMm = Math.round(s.rainfall!.alertLevelMm * 0.8);
    expect(deriveHazardHeaderTile(s).badge).toMatchObject({ tone: 'amber', blink: false });
    s.rainfall!.last72hMm = s.rainfall!.alertLevelMm;
    const red = deriveHazardHeaderTile(s).badge!;
    expect(red).toMatchObject({ tone: 'red', blink: true });
    expect(red.text).toContain('limit crossed');
  });

  it('disappears once the scenario is resolved (deep in steady state, nothing elevated)', () => {
    const t = PHASE_TICKS.cyclone.recovery + STEADY_STATE_BUFFER_TICKS - 1;
    expect(deriveHazardHeaderTile(at('cyclone', t)).badge).toBeUndefined();
  });
});
