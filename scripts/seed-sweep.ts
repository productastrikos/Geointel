import type { HazardMode } from '@shared';
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from '../simulation/state.js';
import { advanceTick } from '../simulation/rules.js';
import { deriveKpis } from '../simulation/kpiDerive.js';
import { PHASE_TICKS } from '../simulation/realism.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const KEYS = ['vulnerable_people_at_risk', 'missing_persons', 'humanitarian_needs', 'villages_cut_off'];

let issues = 0;
for (const hazard of HAZARDS) {
  const peakTick = PHASE_TICKS[hazard].peak_response;
  for (let seedNum = 1; seedNum <= 200; seedNum++) {
    const seed = `sweep-${seedNum}`;
    let state = createInitialState(hazard, fixtures[hazard], seed);
    for (let i = 0; i < peakTick; i++) state = advanceTick(state).state;
    const kpis = deriveKpis(state) as Record<string, number>;
    for (const key of KEYS) {
      const v = kpis[key];
      if (v === undefined || Number.isNaN(v)) {
        console.log(`ISSUE hazard=${hazard} seed=${seed} key=${key} value=${v} (undefined/NaN)`);
        issues++;
      } else if (v <= 0) {
        console.log(`ISSUE hazard=${hazard} seed=${seed} key=${key} value=${v} (zero/negative)`);
        issues++;
      }
    }
    // Broader pass: every KPI key, NaN only (zero is legitimate for many non-headline keys, e.g.
    // "blocked_routes" can be genuinely 0 once a fast-clearing hazard is past its onset).
    for (const [key, v] of Object.entries(kpis)) {
      if (Number.isNaN(v)) {
        console.log(`NaN hazard=${hazard} seed=${seed} key=${key}`);
        issues++;
      }
    }
    // Contradiction check: humanitarian_needs > 0 implies villages_cut_off > 0, and vice versa shouldn't
    // happen (a cut-off village with literally 0 remaining people is a real, if unusual, edge case —
    // flag it as a contradiction candidate rather than a hard issue).
    if (kpis.villages_cut_off > 0 && kpis.humanitarian_needs === 0) {
      console.log(`CONTRADICTION hazard=${hazard} seed=${seed}: villages_cut_off=${kpis.villages_cut_off} but humanitarian_needs=0`);
      issues++;
    }
  }
  console.log(`-- ${hazard} sweep done (seeds 1-200 at peak_response tick ${peakTick}) --`);
}
console.log(`TOTAL ISSUES: ${issues}`);
