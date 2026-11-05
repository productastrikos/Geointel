import type { HazardMode, Severity } from '@shared';
import { createRng, rngInt, type Rng } from './rng.js';
import type {
  SimulationState, ScenarioBaseline, LiveVillage, LiveSensor, LiveRoad, LiveUtility, LiveAsset,
  LiveStock, LiveNdrfTeam, LiveReliefCamp, LiveConvoy, LiveSortie, LiveTask, LiveMover, LiveLesson,
} from './types.js';

const SEVERITY_WEIGHT: Record<Severity, number> = { low: 0.25, medium: 0.5, high: 0.75, critical: 1 };

// A fixed epoch + 1 tick = 1 simulated second, so `at` is a pure function of `tick` — never
// wall-clock — which is required for "same seed gives same run" (byte-identical state) to hold.
const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

function istAt(tick: number): string {
  return new Date(SIM_EPOCH_MS + tick * 1000 + 5.5 * 3600 * 1000).toISOString().replace('Z', '+05:30');
}

/** Builds the engine's live in-memory starting state from the seeded fixture baseline (the initial state, not final numbers). */
export function createInitialState(hazard: HazardMode, baseline: ScenarioBaseline, seed: string): SimulationState {
  const rng = createRng(`${hazard}:${seed}`);

  const severityIndex = baseline.districts.length
    ? baseline.districts.reduce((sum, d) => sum + SEVERITY_WEIGHT[d.severity], 0) / baseline.districts.length
    : 0.5;

  // A road may already be blocked in the baseline fixture itself (e.g. the flood scenario's NH 13
  // section) — villages must start cut off consistently with that, not just once a later scripted
  // event happens to touch a road (the same single-source-of-truth rule `setRoadStatus` enforces later).
  const initiallyCutOff = baseline.roads.some((r) => r.status === 'blocked');

  const villages: LiveVillage[] = baseline.settlements
    .filter((s) => s.kind === 'village' || s.kind === 'town')
    .map((s) => {
      const population = s.population ?? 500;
      const fishermenCount = hazard === 'cyclone' ? Math.round(population * 0.04) : 0;
      // A small, population-independent count of people unaccounted for at onset — bounded so the
      // live Missing Persons register stays a readable table, not one row per percent of a city.
      const missing = rngInt(rng, 0, 4);
      return {
        id: s.id, name: s.name, pos: s.pos, kind: s.kind,
        population, vulnerable: Math.round(population * 0.08),
        evacuated: 0, rescued: 0, missing,
        warned: false, reliefDelivered: false, cutOff: initiallyCutOff,
        fishermenCount, fishermenAccountedFor: 0,
      };
    });

  const reliefCamps: LiveReliefCamp[] = baseline.settlements
    .filter((s) => s.kind === 'shelter' || s.kind === 'school-shelter')
    .map((s) => {
      const capacity = rngInt(rng, 150, 400);
      return { id: s.id, name: s.name, pos: s.pos, capacity, assignedFrom: {}, occupancy: 0, washCompliant: false };
    });

  const hospitalCount = baseline.settlements.filter((s) => s.kind === 'hospital').length;
  const hospitalBeds = hospitalCount > 0 ? { total: hospitalCount * rngInt(rng, 40, 90), occupied: 0 } : undefined;

  const sensors: LiveSensor[] = baseline.sensors.map((s) => ({
    ...s, value: s.reading ? parseFloat(s.reading) || null : null,
  }));

  const roads: LiveRoad[] = baseline.roads.map((r) => ({ ...r }));
  const infraPoints = baseline.infraPoints.map((p) => ({ ...p }));

  const utilities: LiveUtility[] = baseline.utilities.map((u) => ({
    ...u, restoredShare: Math.round((u.power + u.telecom + u.water) / 3),
  }));

  const firstAvailableByCategory = new Set<string>();
  const assets: LiveAsset[] = baseline.assets.map((a) => {
    const neverCycle = a.status === 'Available' && !firstAvailableByCategory.has(a.category);
    if (neverCycle) firstAvailableByCategory.add(a.category);
    return { ...a, neverCycle };
  });

  const stock: LiveStock[] = baseline.stock.map((s) => ({ ...s, deliveredUnits: 0, consumedUnits: 0 }));
  const fuelStockItem = stock.find((s) => /fuel/i.test(s.name));
  const fuelStockHoursLeft = fuelStockItem ? fuelStockItem.hoursLeft : rngInt(rng, 48, 240);

  const ndrfTeams: LiveNdrfTeam[] = baseline.ndrfTeams.map((t) => ({ ...t, dutyHours: 0 }));

  const convoys: LiveConvoy[] = baseline.convoys.map((c) => ({ ...c, progress: 0, delivered: false }));

  const sorties: LiveSortie[] = baseline.movingAssets
    .filter((m) => m.kind === 'helicopter' || m.kind === 'boat')
    .map((m) => ({ id: m.id, kind: m.kind as 'helicopter' | 'boat', planned: rngInt(rng, 4, 10), completed: 0 }));

  const tasks: LiveTask[] = ndrfTeams.map((t) => ({
    id: `task-${t.id}`, teamId: t.id, targetEtaHours: t.responseHrs, completed: t.status === 'Completed',
  }));

  const lessons: LiveLesson[] = baseline.training.map((t, i) => ({
    id: `${t.gapId}-${i}`, closed: false, recommendation: t.recommendation,
    gapTitle: baseline.gaps.find((g) => g.id === t.gapId)?.title,
  }));
  const training = baseline.trainingCalendar.map((t, i) => ({ id: `${t.month}-${i}`, planned: true, completed: false }));

  const movers: LiveMover[] = baseline.movingAssets.map((m) => ({ ...m, progress: 0, pos: m.path[0] ?? [0, 0] }));

  const structuresAssessed = hazard === 'seismic'
    ? { total: Math.max(20, baseline.districts.length * rngInt(rng, 30, 60)), assessed: 0 }
    : undefined;

  const riverLevel = hazard === 'flood'
    ? { current: 1.0 + rng() * 0.6, dangerMark: 1.0 }
    : undefined;

  const inundatedAreaKm2 = hazard === 'flood' ? Math.round(baseline.districts.length * 2 * severityIndex) : undefined;

  return {
    hazard, seed, tick: 0, at: istAt(0), onsetTick: 0,
    villages, sensors, roads, infraPoints, utilities, assets, stock, ndrfTeams, reliefCamps,
    convoys, sorties, requests: [], messages: [], tasks, cutoffVillages: baseline.cutoffVillages.map((c) => ({ ...c })),
    lessons, training, movers,
    districts: baseline.districts.map((d) => ({ ...d })),
    districtsTotal: baseline.districts.length, severityIndex,
    structuresAssessed, aftershocks: [], riverLevel, inundatedAreaKm2, hospitalBeds, fuelStockHoursLeft,
    events: [],
  };
}

export { createRng };
export type { Rng };
