import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../db.js';
import { ensureEngine } from '../simulation/engine.js';
import { loadModuleKpis } from '../lib/scenarioRepo.js';
import { getKpiInsight } from '../modules/kpis/kpiInsight.js';
import { deriveKpis, advanceTick } from '@simulation';
import { KPI_CATALOG } from '../seed/kpiCatalog.js';
import type { HazardMode, KpiModule } from '@shared';
import type { KpiModuleKey } from '@prisma/client';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const CHECKPOINT_TICKS = [0, 50, 100, 150, 200];
const MODULE_TO_DB: Record<KpiModule, KpiModuleKey> = {
  situational_awareness: 'SITUATIONAL_AWARENESS', resources: 'RESOURCES', ndrf: 'NDRF',
  operations: 'OPERATIONS', after_action: 'AFTER_ACTION',
};
const MODULES = Object.keys(MODULE_TO_DB) as KpiModule[];

/**
 * The bug this guards against: the card read the live engine's `deriveKpis` value directly, while
 * the drawer/API read whatever `KpiSnapshot` row happened to sort last — two different numbers for
 * the same KPI at the same tick (confirmed for `vulnerable_people_at_risk`: 0 on the card, ~5k in the
 * drawer). The fix makes both read the live value for "now" — this test advances a real engine
 * instance tick-by-tick and checks `loadModuleKpis` (the card path) agrees with `deriveKpis` for
 * every single catalog key, and `getKpiInsight` (the drawer/API path) agrees for a representative
 * key per module — at 5 checkpoints across 200 ticks, for all 4 hazards.
 */
describe('KPI value consistency: card and drawer/API agree with the live engine, every tick', () => {
  afterAll(async () => { await prisma.$disconnect(); });

  for (const hazard of HAZARDS) {
    it(`${hazard}: loadModuleKpis (card) matches deriveKpis for every catalog key, at 5 checkpoints over 200 ticks`, async () => {
      const engine = await ensureEngine(hazard);
      expect(engine).toBeTruthy();
      if (!engine) return;

      let prevTick = 0;
      for (const targetTick of CHECKPOINT_TICKS) {
        for (let i = prevTick; i < targetTick; i++) engine.state = advanceTick(engine.state).state;
        prevTick = targetTick;

        const live = deriveKpis(engine.state);
        for (const mod of MODULES) {
          const cards = await loadModuleKpis(engine.scenarioId, MODULE_TO_DB[mod], hazard);
          const keysInModule = KPI_CATALOG.filter((m) => m.module === mod && (!m.hazards || m.hazards.includes(hazard)));
          expect(cards.length).toBe(keysInModule.length);
          for (const meta of keysInModule) {
            const card = cards.find((c) => c.id === meta.key);
            expect(card, `${meta.key} missing from loadModuleKpis(${mod})`).toBeTruthy();
            expect(card!.value, `${meta.key} @ tick ${targetTick}`).toBeCloseTo(live[meta.key], 5);
          }
        }
      }
    });

    it(`${hazard}: getKpiInsight (drawer/API) matches deriveKpis for one representative key per module, at 5 checkpoints over 200 ticks`, async () => {
      const engine = await ensureEngine(hazard);
      expect(engine).toBeTruthy();
      if (!engine) return;

      const sampleKeys = MODULES
        .map((mod) => KPI_CATALOG.find((m) => m.module === mod && (!m.hazards || m.hazards.includes(hazard))))
        .filter((m): m is NonNullable<typeof m> => !!m);

      let prevTick = 0;
      for (const targetTick of CHECKPOINT_TICKS) {
        for (let i = prevTick; i < targetTick; i++) engine.state = advanceTick(engine.state).state;
        prevTick = targetTick;

        const live = deriveKpis(engine.state);
        for (const meta of sampleKeys) {
          const insight = await getKpiInsight(hazard, meta.key, '24H', undefined, false, false);
          expect(insight, `${meta.key} missing from getKpiInsight @ tick ${targetTick}`).toBeTruthy();
          expect(insight!.value, `${meta.key} @ tick ${targetTick}`).toBeCloseTo(live[meta.key], 5);
        }
      }
    });
  }

  it('reproduces the originally-reported bug case directly: vulnerable_people_at_risk agrees between loadModuleKpis and getKpiInsight after evacuation has progressed', async () => {
    const engine = await ensureEngine('flood');
    expect(engine).toBeTruthy();
    if (!engine) return;
    for (let i = 0; i < 400; i++) engine.state = advanceTick(engine.state).state;

    const live = deriveKpis(engine.state).vulnerable_people_at_risk;
    const cards = await loadModuleKpis(engine.scenarioId, 'SITUATIONAL_AWARENESS', 'flood');
    const card = cards.find((c) => c.id === 'vulnerable_people_at_risk')!;
    const insight = await getKpiInsight('flood', 'vulnerable_people_at_risk', '24H', undefined, false, false);

    expect(card.value).toBeCloseTo(live, 5);
    expect(insight!.value).toBeCloseTo(live, 5);
  });
});
