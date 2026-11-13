import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import { deriveCoreTiles } from './coreTiles.js';
import { deriveHazardHeaderTile, deriveHazardTiles } from './hazardTiles.js';
import { deriveDrillDown } from './drillDowns.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];

/** Whole-word match only, case-insensitive — "SIMULATED"/"DERIVED"/"LIVE"/"demo" wording must never
 * appear on a main-screen tile or drill-down (brief Stage 3 §9); the EXERCISE SCENARIO tag, the
 * Sources page, and a drawer's own `ProvenanceChip` line are the only exceptions, and none of them
 * are produced by this module. */
const FORBIDDEN = /\b(simulated|derived|live|demo)\b/i;

function assertClean(label: string, text: string | null | undefined) {
  if (!text) return;
  const match = text.match(FORBIDDEN);
  expect(match, `${label} contains forbidden word "${match?.[0]}": "${text}"`).toBeNull();
}

describe('wording audit (KPI rebuild Stage 3 §9): no SIMULATED/DERIVED/LIVE/demo wording on any tile or drill-down', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: no Core/hazard tile or drill-down text mentions SIMULATED/DERIVED/LIVE/demo`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `wording-${hazard}`);
      for (let i = 0; i < 400; i++) state = advanceTick(state).state;

      const coreTiles = deriveCoreTiles(state);
      const header = deriveHazardHeaderTile(state);
      const hazardTiles = deriveHazardTiles(state);
      const allTiles = [...coreTiles, ...hazardTiles];

      for (const t of allTiles) {
        assertClean(`${hazard} tile ${t.id}.label`, t.label);
        assertClean(`${hazard} tile ${t.id}.reason`, t.reason);
        assertClean(`${hazard} tile ${t.id}.value`, t.value);
        assertClean(`${hazard} tile ${t.id}.sub`, t.sub);

        const drillDown = deriveDrillDown(state, t.drillDownKind);
        if (!drillDown) continue;
        assertClean(`${hazard} drilldown ${t.drillDownKind}.title`, drillDown.title);
        assertClean(`${hazard} drilldown ${t.drillDownKind}.summary`, drillDown.summary);
        for (const s of drillDown.sections) {
          assertClean(`${hazard} drilldown ${t.drillDownKind} section "${s.heading}"`, s.heading);
          assertClean(`${hazard} drilldown ${t.drillDownKind} section "${s.heading}" emptyText`, s.emptyText);
          for (const row of s.rows) for (const cell of row.cells) assertClean(`${hazard} drilldown ${t.drillDownKind} section "${s.heading}" row cell`, cell);
        }
      }

      assertClean(`${hazard} header.label`, header.label);
      assertClean(`${hazard} header.reason`, header.reason);
      for (const f of header.fields) {
        assertClean(`${hazard} header field ${f.label}.value`, f.value);
      }
    });
  }
});
