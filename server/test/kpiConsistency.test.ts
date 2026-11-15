import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../db.js';
import { ensureEngine, resetEngine } from '../simulation/engine.js';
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

  it('reproduces the originally-reported bug case directly: people_evacuated agrees between loadModuleKpis and getKpiInsight after evacuation has progressed', async () => {
    const engine = await ensureEngine('flood');
    expect(engine).toBeTruthy();
    if (!engine) return;
    for (let i = 0; i < 400; i++) engine.state = advanceTick(engine.state).state;

    const live = deriveKpis(engine.state).people_evacuated;
    const cards = await loadModuleKpis(engine.scenarioId, 'NDRF', 'flood');
    const card = cards.find((c) => c.id === 'people_evacuated')!;
    const insight = await getKpiInsight('flood', 'people_evacuated', '24H', undefined, false, false);

    expect(card.value).toBeCloseTo(live, 5);
    expect(insight!.value).toBeCloseTo(live, 5);
  });

  // villages_cut_off is still in the active catalog; the other three (vulnerable_people_at_risk,
  // missing_persons, humanitarian_needs) were removed from it in the KPI rebuild (Stage 1) but are
  // checked here via `deriveKpis` directly, which still computes every key regardless of catalog
  // membership (brief rule 2: hide the casualty/population counts from the UI, never delete the data).
  const HEADLINE_RISK_KEYS = ['vulnerable_people_at_risk', 'missing_persons', 'humanitarian_needs', 'villages_cut_off'];
  // Of those 4, only villages_cut_off is still in the active catalog after the KPI rebuild — the
  // card/drawer consistency check below needs keys `loadModuleKpis`/`getKpiInsight` can actually find,
  // so it uses this catalogued-only pair instead.
  const CATALOGUED_HEADLINE_KEYS = ['villages_cut_off', 'blocked_routes'];

  // resetEngine, not ensureEngine: by this point in the file, every hazard already has a cached
  // engine instance several hundred ticks past Peak response (advanced by the describe blocks above).
  // ensureEngine would just return that same stale, already-advanced instance — resetEngine rebuilds
  // it fresh and fast-forwards it back to a genuine Peak-response boot, which is what "at boot" means.
  // This used to pass or fail by luck: `resetEngine` seeded with `Date.now()`, so a different random
  // seed booted on every single test run. Root-caused in A1 (server/simulation/engine.ts's DEMO_SEED,
  // simulation/assistance.ts's clear_road-before-Peak-response race, simulation/rules.ts's landslide
  // clearance-clock restamp) and swept 1-200 per hazard with zero failures — `resetEngine` now always
  // boots the same fixed, verified seed, so this assertion is deterministic by construction; no
  // seed/retry logic needed here.
  it.each(HAZARDS)('%s: at Peak response boot, Vulnerable People at Risk, Missing Persons, Humanitarian Needs and Villages Cut Off are all above 0 — never a mid-incident scenario that reads as fully resolved', async (hazard) => {
    const engine = await resetEngine(hazard);
    expect(engine).toBeTruthy();
    if (!engine) return;
    const live = deriveKpis(engine.state);
    for (const key of HEADLINE_RISK_KEYS) {
      expect(live[key], `${key} at Peak response boot for ${hazard}`).toBeGreaterThan(0);
    }
  });

  it.each(HAZARDS)('%s: catalogued headline KPIs stay equal across card (loadModuleKpis), drawer/API (getKpiInsight) and the live engine, at 5 checkpoints over 200 ticks from Peak response boot', async (hazard) => {
    const engine = await resetEngine(hazard);
    expect(engine).toBeTruthy();
    if (!engine) return;

    let prevTick = 0;
    for (const targetTick of CHECKPOINT_TICKS) {
      for (let i = prevTick; i < targetTick; i++) engine.state = advanceTick(engine.state).state;
      prevTick = targetTick;

      const live = deriveKpis(engine.state);
      const cards = await loadModuleKpis(engine.scenarioId, 'SITUATIONAL_AWARENESS', hazard);
      const opsCards = await loadModuleKpis(engine.scenarioId, 'OPERATIONS', hazard);
      for (const key of CATALOGUED_HEADLINE_KEYS) {
        const card = cards.find((c) => c.id === key) ?? opsCards.find((c) => c.id === key);
        expect(card, `${key} missing from any module's card list @ tick ${targetTick}`).toBeTruthy();
        const insight = await getKpiInsight(hazard, key, '24H', undefined, false, false);
        expect(insight, `${key} missing from getKpiInsight @ tick ${targetTick}`).toBeTruthy();
        expect(card!.value, `${key} card @ tick ${targetTick}`).toBeCloseTo(live[key], 5);
        expect(insight!.value, `${key} drawer/API @ tick ${targetTick}`).toBeCloseTo(live[key], 5);
      }
    }
  });
});
