import { createInitialState, advanceTick, deriveKpis, PHASE_TICKS, DEFAULT_BOOT_PHASE } from '@simulation';
import type { HazardMode, KpiPolarity } from '@shared';
import { prisma } from '../db.js';
import { loadBaselineFromDb } from '../lib/scenarioRepo.js';
import { kpiHistory } from './lib/rng.js';

/**
 * Seeds each KPI's target, thresholds and history FROM the live engine's own Peak-response value, so
 * the card, the drawer and the status chip all describe the same number. (The earlier seed generated
 * targets from fixture anchors — e.g. "378 rescued vs a 4k target" — which made nearly everything
 * read Critical.) Run after every scenario is seeded, before the contract validation.
 */

/** Aspirational targets that don't depend on the current value (rates, days of cover, SLAs). */
const FIXED_TARGET: Record<string, number> = {
  medical_supplies_stock: 7, food_water_stock: 8, fuel_stock_days: 8,
  hospital_bed_availability: 100, shelter_capacity_utilization: 60, equipment_readiness: 85, resources_deployed: 70,
  average_response_time_ndrf: 45, team_availability: 90,
  average_delivery_time: 8, blocked_routes: 5, unmet_relief_requirements: 8, villages_cut_off: 5,
  helicopter_sorties_vs_plan: 100, lifelines_restored: 85, interagency_requests_fulfilled: 90, average_blockage_clearance_time: 8,
  mission_success_rate: 80, rescue_success_rate: 85, relief_coverage: 65,
  early_warning_reach: 95, evacuated_before_landfall: 95, fishermen_accounted_for: 99, structures_assessed: 80,
  aftershock_max_magnitude: 4, river_level_vs_danger_mark: 100,
};

/** Hand-set thresholds where the generic 75%/140% multipliers would be wrong. */
const FIXED_THRESHOLDS: Record<string, { warning: number; critical: number }> = {
  river_level_vs_danger_mark: { warning: 100, critical: 125 },
};

function hash01(s: string, salt: string): number {
  let h = 2166136261;
  const str = `${s}:${salt}`;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}

function thresholdsFor(polarity: KpiPolarity, target: number): { warning?: number; critical?: number } {
  if (polarity === 'higher_better') {
    const warning = Math.max(1, Math.round(target * 0.75));
    let critical = Math.round(target * 0.55);
    if (critical >= warning) critical = Math.max(0, warning - 1);
    return { warning, critical };
  }
  if (polarity === 'lower_better') {
    let warning = Math.round(target * 1.4);
    if (warning <= target) warning = target + 1;
    let critical = Math.round(target * 1.9);
    if (critical <= warning) critical = warning + 1;
    return { warning, critical };
  }
  if (polarity === 'target_band') {
    let warning = Math.round(target * 1.2);
    if (warning <= target) warning = target + 1;
    let critical = Math.round(target * 1.4);
    if (critical <= warning) critical = warning + 1;
    return { warning, critical };
  }
  return {};
}

/** Target for a value-relative KPI: ~70% land On track and ~30% Watch, deterministically per hazard+KPI. */
function relativeTarget(hazard: HazardMode, key: string, polarity: KpiPolarity, v: number): number {
  const watch = hash01(`${hazard}:${key}`, 'tier') >= 0.7;
  const j = hash01(`${hazard}:${key}`, 'jit');
  if (polarity === 'higher_better') return Math.max(1, Math.round(v * (watch ? 1.45 + 0.2 * j : 1.1 + 0.15 * j)));
  if (polarity === 'lower_better') return Math.max(1, Math.round(v / (watch ? 1.5 + 0.25 * j : 1 + 0.2 * j)));
  if (polarity === 'target_band') return Math.max(1, Math.round(v * 0.9));
  return Math.round(v * 100) / 100;
}

export async function calibrateKpis(hazards: HazardMode[]): Promise<void> {
  for (const hazard of hazards) {
    const loaded = await loadBaselineFromDb(hazard);
    if (!loaded) continue;

    let state = createInitialState(hazard, loaded.baseline, `${hazard}-v1`);
    const peak = PHASE_TICKS[hazard][DEFAULT_BOOT_PHASE];
    while (state.tick < peak) state = advanceTick(state).state;
    const live = deriveKpis(state);

    const rows = await prisma.scenarioKpi.findMany({ where: { scenarioId: loaded.scenarioId } });
    const now = Date.now();
    let n = 0;
    for (const row of rows) {
      const v = live[row.key];
      if (v === undefined) continue;
      const polarity = row.polarity.toLowerCase() as KpiPolarity;

      const target = FIXED_TARGET[row.key] ?? relativeTarget(hazard, row.key, polarity, v);
      const th = FIXED_THRESHOLDS[row.key] ?? thresholdsFor(polarity, target);
      await prisma.scenarioKpi.update({
        where: { id: row.id },
        data: { target, thresholdWarning: th.warning ?? null, thresholdCritical: th.critical ?? null },
      });

      await prisma.kpiSnapshot.deleteMany({ where: { kpiId: row.id, source: 'SEED' } });
      const history = kpiHistory(`${hazard}:${row.key}`, v);
      await prisma.kpiSnapshot.createMany({
        data: history.map((h) => {
          const recordedAt = new Date(now - h.hoursAgo * 3600 * 1000);
          return { kpiId: row.id, value: h.value, recordedAt, source: 'SEED' as const, tick: -Math.round(h.hoursAgo * 3600), simulatedAt: recordedAt };
        }),
      });
      n += 1;
    }
    console.log(`  calibrated ${hazard}: ${n} KPIs against the live Peak-response engine`);
  }
}
