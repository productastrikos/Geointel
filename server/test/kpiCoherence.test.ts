import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../db.js';
import { resetEngine } from '../simulation/engine.js';
import { loadModuleKpis } from '../lib/scenarioRepo.js';
import { deriveKpis, advanceTick } from '@simulation';
import type { HazardMode, KpiModule, KpiPolarity, KpiStatusValue } from '@shared';
import type { KpiModuleKey } from '@prisma/client';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const CHECKPOINT_TICKS = [0, 50, 100, 150, 200];
const MODULE_TO_DB: Record<KpiModule, KpiModuleKey> = {
  situational_awareness: 'SITUATIONAL_AWARENESS', resources: 'RESOURCES', ndrf: 'NDRF',
  operations: 'OPERATIONS', after_action: 'AFTER_ACTION',
};
const MODULES = Object.keys(MODULE_TO_DB) as KpiModule[];

describe('cross-KPI coherence at a fresh Peak response boot', () => {
  afterAll(async () => { await prisma.$disconnect(); });

  it('flood: river level above the danger mark implies real inundation, and the headline counts stay internally consistent', async () => {
    const engine = await resetEngine('flood');
    expect(engine).toBeTruthy();
    if (!engine) return;
    const k = deriveKpis(engine.state);
    expect(k.river_level_vs_danger_mark).toBeGreaterThan(100);
    expect(k.river_level_vs_danger_mark).toBeLessThan(160); // plausible range, not a runaway number
    expect(k.inundated_area).toBeGreaterThan(0);
    expect(k.displaced_population).toBeLessThanOrEqual(k.total_affected_population);
    expect(k.confirmed_casualties).toBeLessThanOrEqual(k.total_affected_population);
    expect(k.missing_persons).toBeLessThanOrEqual(k.total_affected_population);
  });

  it('cyclone: evacuation is well ahead of landfall and utilities are genuinely out, not untouched or already fully restored', async () => {
    const engine = await resetEngine('cyclone');
    expect(engine).toBeTruthy();
    if (!engine) return;
    const k = deriveKpis(engine.state);
    expect(k.evacuated_before_landfall).toBeGreaterThan(50);
    expect(k.lifelines_restored).toBeLessThan(100);
    expect(k.displaced_population).toBeLessThanOrEqual(k.total_affected_population);
    expect(k.confirmed_casualties).toBeLessThanOrEqual(k.total_affected_population);
  });

  it('landslide: a cut-off village implies a real blocked route behind it, never a dangling count', async () => {
    const engine = await resetEngine('landslide');
    expect(engine).toBeTruthy();
    if (!engine) return;
    const k = deriveKpis(engine.state);
    if (k.villages_cut_off > 0) expect(k.blocked_routes).toBeGreaterThan(0);
    expect(k.displaced_population).toBeLessThanOrEqual(k.total_affected_population);
    expect(k.confirmed_casualties).toBeLessThanOrEqual(k.total_affected_population);
  });

  it('seismic: aftershock count and magnitude agree, and displacement is no longer stuck at zero (people whose homes are damaged do relocate)', async () => {
    const engine = await resetEngine('seismic');
    expect(engine).toBeTruthy();
    if (!engine) return;
    const k = deriveKpis(engine.state);
    if (k.aftershock_count === 0) expect(k.aftershock_max_magnitude).toBe(0);
    else expect(k.aftershock_max_magnitude).toBeGreaterThan(0);
    expect(k.displaced_population).toBeGreaterThan(0);
    expect(k.displaced_population).toBeLessThanOrEqual(k.total_affected_population);
    expect(k.confirmed_casualties).toBeLessThanOrEqual(k.total_affected_population);
  });
});

/** Mirrors `thresholdSegments()` in `src/components/kpi/KpiCard.tsx` exactly — an independent
 * re-implementation of "which coloured band is active", not a second call into the status function
 * under test, so this genuinely catches `computeKpiStatus` drifting from what the card's dots show. */
function expectedBandStatus(
  polarity: KpiPolarity, value: number, warning: number, critical: number, target: number | undefined,
): KpiStatusValue {
  if (polarity === 'target_band' && target !== undefined) {
    const deviation = Math.abs(value - target);
    const wDist = Math.abs(warning - target);
    const cDist = Math.abs(critical - target);
    if (deviation < wDist) return 'on_track';
    if (deviation < cDist) return 'watch';
    return 'critical';
  }
  if (polarity === 'higher_better') {
    if (value <= critical) return 'critical';
    if (value <= warning) return 'watch';
    return 'on_track';
  }
  // lower_better
  if (value <= warning) return 'on_track';
  if (value <= critical) return 'watch';
  return 'critical';
}

describe('KPI status always matches the active threshold band shown on the card', () => {
  afterAll(async () => { await prisma.$disconnect(); });

  for (const hazard of HAZARDS) {
    it(`${hazard}: every KPI's status equals the band its own value/thresholds/polarity put it in, at 5 checkpoints over 200 ticks from Peak response boot`, async () => {
      const engine = await resetEngine(hazard);
      expect(engine).toBeTruthy();
      if (!engine) return;

      let prevTick = 0;
      for (const targetTick of CHECKPOINT_TICKS) {
        for (let i = prevTick; i < targetTick; i++) engine.state = advanceTick(engine.state).state;
        prevTick = targetTick;

        for (const mod of MODULES) {
          const cards = await loadModuleKpis(engine.scenarioId, MODULE_TO_DB[mod], hazard);
          for (const card of cards) {
            if (card.polarity === 'neutral' || card.thresholdWarning === undefined || card.thresholdCritical === undefined) continue;
            const expected = expectedBandStatus(card.polarity, card.value, card.thresholdWarning, card.thresholdCritical, card.target);
            expect(card.status, `${card.id} @ tick ${targetTick}: value ${card.value}, warning ${card.thresholdWarning}, critical ${card.thresholdCritical}`).toBe(expected);
          }
        }
      }
    });
  }
});
