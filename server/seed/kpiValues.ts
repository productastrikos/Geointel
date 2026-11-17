import type { HazardMode, KpiPolarity } from '@shared';
import { KPI_CATALOG } from './kpiCatalog.js';

export interface KpiValueSet {
  value: number;
  target: number;
  previousValue: number;
  thresholdWarning?: number;
  thresholdCritical?: number;
}

// Anchors drawn directly from each scenario's existing fixture data (the
// original 5-KPI set authored for the front-end-only build), so the KPIs
// that already existed keep continuity with the UI as built so far.
const ANCHORS: Record<HazardMode, { affected: number; evacuated: number; rescued: number; sheltersPct: number; roadsBlocked: number; districts: number; severity: number }> = {
  cyclone: { affected: 928000, evacuated: 214500, rescued: 3300, sheltersPct: 76, roadsBlocked: 18, districts: 10, severity: 0.72 },
  flood: { affected: 62000, evacuated: 15400, rescued: 640, sheltersPct: 71, roadsBlocked: 9, districts: 7, severity: 0.65 },
  landslide: { affected: 16500, evacuated: 2100, rescued: 60, sheltersPct: 48, roadsBlocked: 6, districts: 5, severity: 0.55 },
  seismic: { affected: 68000, evacuated: 11200, rescued: 54, sheltersPct: 82, roadsBlocked: 5, districts: 6, severity: 0.78 },
};

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rngFor(seedKey: string): () => number {
  let a = hashSeed(seedKey);
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Deterministic jitter in [1-pct, 1+pct], seeded by hazard+key so re-seeding reproduces the same numbers. */
function jitter(hazard: HazardMode, key: string, pct = 0.18): number {
  const rng = rngFor(`${hazard}:${key}`);
  return 1 + (rng() * 2 - 1) * pct;
}

const VALUE_FN: Record<string, (a: typeof ANCHORS.flood, hazard: HazardMode) => number> = {
  total_affected_population: (a) => a.affected,
  confirmed_casualties: (a, h) => Math.round(a.affected * 0.0012 * a.severity * jitter(h, 'casualties')),
  displaced_population: (a) => a.evacuated,
  critical_zones: (a, h) => Math.max(1, Math.round(a.districts * 0.4 * jitter(h, 'critzones'))),
  infrastructure_damage: (a, h) => Math.round(Math.min(95, 15 + a.severity * 60 * jitter(h, 'infra'))),
  unassessed_locations: (a, h) => Math.max(1, Math.round(a.districts * 0.9 * jitter(h, 'unassessed'))),
  humanitarian_needs: (a, h) => Math.round((a.affected / 4.6) * 0.3 * jitter(h, 'humneeds')),
  missing_persons: (a, h) => Math.max(0, Math.round(a.affected * 0.00008 * a.severity * jitter(h, 'missing'))),

  total_available_resources: (a, h) => Math.round(400 + a.districts * 60 * jitter(h, 'totalres')),
  resources_deployed: (a, h) => Math.round(Math.min(95, 40 + a.severity * 45 * jitter(h, 'resdeployed'))),
  operational_vehicles: (a, h) => Math.round(10 + a.districts * 3.5 * jitter(h, 'vehicles')),
  medical_supplies_stock: (a, h) => Math.max(1, Math.round(16 - a.severity * 8 * jitter(h, 'medstock'))),
  food_water_stock: (a, h) => Math.max(1, Math.round(18 - a.severity * 7 * jitter(h, 'foodstock'))),
  shelter_capacity_utilization: (a) => a.sheltersPct,
  equipment_readiness: (a, h) => Math.round(Math.min(98, 70 + (1 - a.severity) * 25 * jitter(h, 'equipready'))),
  resource_shortages: (a, h) => Math.max(1, Math.round(2 + a.severity * 6 * jitter(h, 'shortages'))),

  teams_deployed: (a, h) => Math.max(1, Math.round(a.districts * 0.4 * jitter(h, 'teamsdep'))),
  personnel_deployed: (a, h) => Math.max(15, Math.round(a.districts * 14 * jitter(h, 'persdep'))),
  active_rescue_operations: (_a, h) => ({ flood: 3, cyclone: 2, landslide: 2, seismic: 1 }[h] ?? 1),
  people_rescued: (a) => a.rescued,
  people_evacuated: (a) => a.evacuated,
  rescue_missions_pending: (a, h) => Math.max(2, Math.round(a.districts * 0.5 * a.severity * jitter(h, 'missionspending'))),
  average_response_time_ndrf: (a, h) => Math.round(35 + a.severity * 45 * jitter(h, 'resptime1')),
  team_availability: (a, h) => Math.round(Math.max(35, 85 - a.severity * 30 * jitter(h, 'teamavail'))),

  relief_missions: (a, h) => Math.max(1, Math.round(a.districts * 2.2 * jitter(h, 'reliefmissions'))),
  missions_completed: (a, h) => Math.max(1, Math.round(a.districts * 1.6 * jitter(h, 'missionsdone'))),
  relief_distribution_rate: (a, h) => Math.round(80 + a.districts * 40 * jitter(h, 'distrate')),
  pending_deliveries: (a, h) => Math.max(1, Math.round(2 + a.districts * 0.5 * jitter(h, 'pendingdel'))),
  delivery_success_rate: (a, h) => Math.round(Math.min(97, 78 + (1 - a.severity) * 18 * jitter(h, 'delsuccess'))),
  average_delivery_time: (a, h) => Math.round(3 + a.severity * 10 * jitter(h, 'avgdeltime')),
  accessible_routes: (a, h) => Math.round(Math.max(40, 92 - a.severity * 35 * jitter(h, 'accessroutes'))),
  blocked_routes: (a) => a.roadsBlocked,
  medical_assistance_delivered: (a, h) => Math.round(a.affected * 0.015 * jitter(h, 'medassist')),
  unmet_relief_requirements: (a, h) => Math.max(1, Math.round(2 + a.districts * 0.7 * a.severity * jitter(h, 'unmetreq'))),

  total_missions_conducted: (a, h) => Math.max(2, Math.round(a.districts * 3.5 * jitter(h, 'totalmissions'))),
  mission_success_rate: (a, h) => Math.round(Math.min(96, 72 + (1 - a.severity) * 22 * jitter(h, 'missionsuccess'))),
  average_response_time_aar: (a, h) => Math.round(38 + a.severity * 42 * jitter(h, 'resptime2')),
  rescue_success_rate: (a, h) => Math.round(Math.min(95, 70 + (1 - a.severity) * 24 * jitter(h, 'rescuesuccess'))),
  relief_coverage: (a, h) => Math.round(Math.min(92, 45 + (1 - a.severity) * 40 * jitter(h, 'reliefcov'))),
  resource_utilization: (a, h) => Math.round(60 + a.severity * 25 * jitter(h, 'resutil')),
  unresolved_incidents: (a, h) => Math.max(1, Math.round(1 + a.districts * 0.6 * a.severity * jitter(h, 'unresolved'))),
  infrastructure_restoration: (a, h) => Math.round(Math.min(90, 20 + (1 - a.severity) * 55 * jitter(h, 'infrarestore'))),
  outstanding_recommendations: (a, h) => Math.max(1, Math.round(2 + a.districts * 0.5 * jitter(h, 'outstandingrec'))),

  // ---- Revised KPI set additions ----
  villages_cut_off: (a, h) => Math.max(2, Math.round(a.roadsBlocked * 0.6 * jitter(h, 'villagescutoff'))),
  vulnerable_people_at_risk: (a, h) => Math.round(a.affected * 0.08 * jitter(h, 'vulnerable')),
  early_warning_reach: (a, h) => Math.round(Math.min(98, 55 + (1 - a.severity) * 35 * jitter(h, 'ewreach'))),
  hospital_bed_availability: (a, h) => Math.max(5, Math.round(120 - a.severity * 60 * jitter(h, 'hospbeds'))),
  fuel_stock_days: (a, h) => Math.max(1, Math.round(12 - a.severity * 5 * jitter(h, 'fuelstock'))),
  helicopter_sorties_vs_plan: (a, h) => Math.round(Math.min(130, 60 + (1 - a.severity) * 40 * jitter(h, 'helisorties'))),
  time_to_first_rescue: (a, h) => Math.round(25 + a.severity * 35 * jitter(h, 'firstrescue')),
  team_duty_hours: (_a, h) => ({ flood: 14, cyclone: 18, landslide: 11, seismic: 9 }[h] ?? 12),
  villages_reached_with_relief: (a, h) => Math.max(1, Math.round(a.districts * 1.8 * jitter(h, 'villagesrelief'))),
  lifelines_restored: (a, h) => Math.round(Math.min(92, 35 + (1 - a.severity) * 45 * jitter(h, 'lifelines'))),
  interagency_requests_fulfilled: (a, h) => Math.round(Math.min(95, 55 + (1 - a.severity) * 35 * jitter(h, 'interagency'))),
  average_acknowledgement_time: (a, h) => Math.round(4 + a.severity * 10 * jitter(h, 'ackavg')),
  relief_camps_wash_compliance: (a, h) => Math.round(Math.min(96, 50 + (1 - a.severity) * 40 * jitter(h, 'washcompliance'))),
  lessons_closed: (a, h) => Math.round(Math.min(90, 30 + (1 - a.severity) * 40 * jitter(h, 'lessonsclosed'))),
  training_drill_coverage: (a, h) => Math.round(Math.min(95, 55 + (1 - a.severity) * 30 * jitter(h, 'trainingcoverage'))),
  sop_compliance: (a, h) => Math.round(Math.min(94, 50 + (1 - a.severity) * 35 * jitter(h, 'sopcompliance'))),

  // Hazard-specific (still given a generator for every hazard — unused rows are simply never seeded, see run.ts)
  survivors_extracted: (a, h) => Math.max(1, Math.round(a.rescued * 0.7 * jitter(h, 'survivors'))),
  evacuated_before_landfall: (a, h) => Math.round(Math.min(95, 60 + (1 - a.severity) * 30 * jitter(h, 'evaclandfall'))),
  fishermen_accounted_for: (a, h) => Math.round(Math.min(99, 70 + (1 - a.severity) * 25 * jitter(h, 'fishermen'))),
  river_level_vs_danger_mark: (a, h) => Math.round(Math.min(150, 80 + a.severity * 45 * jitter(h, 'riverlevel'))),
  inundated_area: (a, h) => Math.max(1, Math.round(a.districts * 8 * a.severity * jitter(h, 'inundated'))),
  average_blockage_clearance_time: (a, h) => Math.round(3 + a.severity * 9 * jitter(h, 'blockageclear')),
  stranded_travellers_rescued: (a, h) => Math.max(2, Math.round(a.districts * 4 * jitter(h, 'strandedrescued'))),
  structures_assessed: (a, h) => Math.round(Math.min(92, 35 + (1 - a.severity) * 45 * jitter(h, 'structuresassessed'))),
  aftershock_count: (a, h) => Math.max(1, Math.round(3 + a.severity * 10 * jitter(h, 'aftershockcount'))),
  aftershock_max_magnitude: (a, h) => Math.round((3.8 + a.severity * 2.2) * jitter(h, 'aftershockmag') * 10) / 10,
};

function thresholdsFor(polarity: KpiPolarity, value: number, target: number): { warning?: number; critical?: number } {
  if (polarity === 'higher_better') {
    return { warning: Math.round(target * 0.75), critical: Math.round(target * 0.55) };
  }
  if (polarity === 'lower_better') {
    return { warning: Math.round(target * 1.4), critical: Math.round(target * 1.9) };
  }
  if (polarity === 'target_band') {
    return { warning: Math.round(target * 1.2), critical: Math.round(target * 1.4) };
  }
  return {};
}

export function kpiValuesFor(hazard: HazardMode): Record<string, KpiValueSet> {
  const a = ANCHORS[hazard];
  const out: Record<string, KpiValueSet> = {};
  for (const meta of KPI_CATALOG) {
    const fn = VALUE_FN[meta.key];
    if (!fn) throw new Error(`No value generator for KPI "${meta.key}" — add one to seed/kpiValues.ts`);
    const value = fn(a, hazard);
    const better = meta.polarity === 'higher_better' ? 1.22 : meta.polarity === 'lower_better' ? 0.68 : 1;
    const rawTarget = meta.polarity === 'target_band' ? Math.round(value * 0.9) : Math.max(0, Math.round(value * better));
    // A percentage target can never ask for more than 100% (brief follow-up §11 — "Target 104.0%"
    // was this multiplier pushing an already-near-100% value's aspirational target past the ceiling).
    const target = meta.unit === '%' ? Math.min(100, rawTarget) : rawTarget;
    const previousValue = Math.max(0, Math.round(value * jitter(hazard, meta.key + ':prev', 0.12)));
    const th = thresholdsFor(meta.polarity, value, target || value);
    out[meta.key] = { value, target, previousValue, thresholdWarning: th.warning, thresholdCritical: th.critical };
  }
  return out;
}
