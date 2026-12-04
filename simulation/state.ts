import type { HazardMode } from '@shared';
import { createRng, rngInt, type Rng } from './rng.js';
import { pointToPolylineDistanceKm } from './geo.js';
import { getScriptedEvents } from './events.js';
import { PHASE_TICKS, STEADY_STATE_BUFFER_TICKS, WAVE_JITTER_TICKS } from './realism.js';
import type {
  SimulationState, ScenarioBaseline, LiveVillage, LiveSensor, LiveRoad, LiveUtility, LiveAsset,
  LiveStock, LiveNdrfTeam, LiveReliefCamp, LiveConvoy, LiveSortie, LiveTask, LiveMover, LiveLesson,
  LiveHospital, SimulationEventRecord, LivePort, LiveLandslideAlert,
} from './types.js';

/** A village's own access roads: the nearest road, plus any other road within 25% extra distance
 * (a plausible alternate route) — so `cutOff` can be computed per village from real connectivity
 * instead of a single scenario-wide "any road blocked" flag. */
function assignAccessRoads(pos: LiveVillage['pos'], roads: LiveRoad[]): string[] {
  if (roads.length === 0) return [];
  const distances = roads.map((r) => ({ id: r.id, d: pointToPolylineDistanceKm(pos, r.path) })).sort((a, b) => a.d - b.d);
  const nearest = distances[0].d;
  return distances.filter((x) => x.d <= nearest * 1.25 + 2).map((x) => x.id);
}

// A fixed epoch + 1 tick = 1 simulated second, so `at` is a pure function of `tick` — never
// wall-clock — which is required for "same seed gives same run" (byte-identical state) to hold.
// See the long comment on rules.ts's own istAt for why this isn't rescaled to match
// TICKS_PER_SIMULATED_HOUR despite the resulting clock/phase-label mismatch (brief §6): doing so
// breaks real KPI history-window correctness elsewhere, confirmed via the DB-backed test suite.
const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

function istAt(tick: number): string {
  return new Date(SIM_EPOCH_MS + tick * 1000 + 5.5 * 3600 * 1000).toISOString().replace('Z', '+05:30');
}

/** Builds the engine's live in-memory starting state from the seeded fixture baseline (the initial state, not final numbers). */
export function createInitialState(hazard: HazardMode, baseline: ScenarioBaseline, seed: string): SimulationState {
  const rng = createRng(`${hazard}:${seed}`);

  const roads: LiveRoad[] = baseline.roads.map((r) => ({ ...r }));

  const villages: LiveVillage[] = baseline.settlements
    .filter((s) => s.kind === 'village' || s.kind === 'town')
    .map((s) => {
      const population = s.population ?? 500;
      const fishermenCount = hazard === 'cyclone' ? Math.round(population * 0.04) : 0;
      // Scaled to population (not a flat 0-4 regardless of village size) — a small hazard with few,
      // small villages was exhausting its entire missing-persons pool via the background trickle
      // (advanceCasualtyTrickle) well before Peak response, let alone Recovery. ~1% of population,
      // floored at 2 so even the smallest village starts with a real, searchable case.
      const missing = Math.max(2, Math.round(population * 0.01));
      const accessRoadIds = assignAccessRoads(s.pos, roads);
      // A village may already be cut off by the baseline fixture itself (e.g. a road fixture seeded
      // already-blocked) — computed from ITS OWN access roads, not a scenario-wide flag.
      const cutOff = accessRoadIds.length > 0 && accessRoadIds.every((id) => roads.find((r) => r.id === id)?.status === 'blocked');
      return {
        id: s.id, name: s.name, pos: s.pos, kind: s.kind,
        population, vulnerable: Math.round(population * 0.08),
        evacuated: 0, rescued: 0, missing, casualties: 0,
        warned: false, reliefDelivered: false, accessRoadIds, cutOff, etaHrs: cutOff ? 3 : 1,
        fishermenCount, fishermenAccountedFor: 0,
      };
    });

  const hospitals: LiveHospital[] = baseline.settlements
    .filter((s) => s.kind === 'hospital')
    .map((s) => ({ id: s.id, name: s.name, pos: s.pos }));

  // Sized relative to this scenario's own real vulnerable population, not a flat 150-400 regardless
  // of scale — the named shelters stand in for the full cluster of real camps a district actually
  // runs (the same "one named entity, scenario-scale number" convention `humanitarianNeeds.ts` uses
  // for stock), so total capacity and real evacuation volume stay in the same order of magnitude.
  // The previous flat range left every scenario's shelters structurally guaranteed to hit 100%
  // occupied almost immediately — a "Shelter Occupancy" tile that's always Red purely from how
  // capacity was seeded, not from anything that happened in the response (follow-up fix §12).
  const totalVulnerable = villages.reduce((s, v) => s + v.vulnerable, 0);
  const totalVillagePopulation = villages.reduce((s, v) => s + v.population, 0);
  const shelterSettlements = baseline.settlements.filter((s) => s.kind === 'shelter' || s.kind === 'school-shelter');
  // Takes whichever estimate is larger: 1.4x the vulnerable population (cyclone/flood evacuate only
  // up to a capped share of `vulnerable`) or 35% of total population (seismic/landslide displacement
  // trends toward the full population instead) — covers both evacuation patterns with real headroom.
  const estimatedMaxEvacuees = Math.max(totalVulnerable * 1.4, totalVillagePopulation * 0.35);
  // Landslide and earthquake displace most of a small population into only a handful of camps, so the
  // 1:1 estimate left them completely full ("100% occupied") — give those hazards real headroom.
  const campHeadroom = hazard === 'landslide' || hazard === 'seismic' ? 1.8 : 1;
  const capacityPerCamp = shelterSettlements.length > 0 ? Math.max(200, Math.round((estimatedMaxEvacuees * campHeadroom) / shelterSettlements.length)) : 300;
  const reliefCamps: LiveReliefCamp[] = shelterSettlements.map((s) => {
    const capacity = Math.round(capacityPerCamp * (0.85 + rngInt(rng, 0, 30) / 100));
    return { id: s.id, name: s.name, pos: s.pos, capacity, assignedFrom: {}, occupancy: 0, washCompliant: false };
  });

  const hospitalCount = baseline.settlements.filter((s) => s.kind === 'hospital').length;
  const hospitalBeds = hospitalCount > 0 ? { total: hospitalCount * rngInt(rng, 40, 90), occupied: 0 } : undefined;

  const sensors: LiveSensor[] = baseline.sensors.map((s) => ({
    ...s, value: s.reading ? parseFloat(s.reading) || null : null,
  }));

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

  const ndrfTeams: LiveNdrfTeam[] = baseline.ndrfTeams.map((t) => ({ ...t, dutyHours: 0, basePos: t.pos, totalMissionsCompleted: 0 }));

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
    ? { current: 0.55, dangerMark: 1.0, laggedRain: 0, surge: 0 }
    : undefined;

  const inundatedAreaKm2 = hazard === 'flood' ? 0 : undefined;
  const agencyNames = baseline.agencies.map((a) => a.name);

  // Named Saurashtra-Kutch ports and Jamnagar's refinery complex (brief Stage 2) — the fixture's own
  // ports (Porbandar, Okha) plus the specific sites the brief names, all starting unsecured.
  const ports: LivePort[] | undefined = hazard === 'cyclone'
    ? [
        ...baseline.infraPoints.filter((p) => p.kind === 'port').map((p): LivePort => ({ id: p.id, name: p.name, kind: 'port', pos: p.pos, secured: false })),
        { id: 'port-kandla', name: 'Deendayal Port (Kandla)', kind: 'port', pos: [23.0, 70.22], secured: false },
        { id: 'port-mundra', name: 'Mundra Port', kind: 'port', pos: [22.84, 69.7], secured: false },
        { id: 'port-pipavav', name: 'Pipavav Port', kind: 'port', pos: [20.92, 71.5], secured: false },
        { id: 'industrial-jamnagar', name: 'Jamnagar Refineries', kind: 'industrial', pos: [22.3, 70.05], secured: false },
      ]
    : undefined;

  const fishingFleetSize = rngInt(rng, 180, 260);
  const fishingBoats = hazard === 'cyclone' ? { atSea: fishingFleetSize, returned: 0, totalRegistered: fishingFleetSize } : undefined;

  // Seismic also tracks rainfall: a rain band arriving over quake-shaken slopes is the compound-risk case
  // (compoundRisk.ts). It starts dry; `advanceSeismicRainfall` brings the band in.
  const rainfall = hazard === 'landslide' ? { last24hMm: 40, last72hMm: 90, alertLevelMm: 200 }
    : hazard === 'seismic' ? { last24hMm: 12, last72hMm: 30, alertLevelMm: 200 }
    : undefined;
  const landslideAlerts: LiveLandslideAlert[] | undefined = hazard === 'landslide'
    ? baseline.districts.slice(0, Math.min(3, baseline.districts.length)).map((d, i) => ({
        id: `alert-${i}`, level: i === 0 ? 'danger' : i === 1 ? 'warning' : 'watch',
        district: d.name, center: d.center, radiusKm: 8 + i * 4,
        actionTaken: i === 0 ? 'Evacuation of fragile homes ordered' : 'Monitoring; evacuation on standby',
      }))
    : undefined;

  const mainShock = hazard === 'seismic'
    ? { magnitude: 6.8, depthKm: 10, epicenter: baseline.footprint?.zones?.[0]?.center ?? baseline.center }
    : undefined;

  const state: SimulationState = {
    hazard, seed, tick: 0, at: istAt(0), onsetTick: 0,
    villages, sensors, roads, infraPoints, utilities, assets, stock, ndrfTeams, hospitals, reliefCamps,
    convoys, sorties, requests: [], messages: [], emergencyCalls: [], emergencyCallsTotal: 0, tasks, cutoffVillages: baseline.cutoffVillages.map((c) => ({ ...c })),
    lessons, training, movers, alerts: [], alertSeq: 0, pendingAlertStreaks: {}, incidents: [], incidentSeq: 0,
    assistanceRequests: [], assistanceRequestSeq: 0, routineMissions: [], routineMissionSeq: 0, demoMode: false,
    nextWaveAtTick: PHASE_TICKS[hazard].recovery + STEADY_STATE_BUFFER_TICKS + rngInt(rng, 0, WAVE_JITTER_TICKS),
    agencyNames,
    interagencyFulfilledEma: 70,
    coreTileHistory: [],
    districts: baseline.districts.map((d) => ({ ...d })),
    districtsTotal: baseline.districts.length,
    kpiThresholds: baseline.kpiThresholds ?? {},
    structuresAssessed, aftershocks: [], tremors: hazard === 'seismic' ? [] : undefined, riverLevel, inundatedAreaKm2, hospitalBeds, fuelStockHoursLeft,
    ports, fishingBoats, rainfall, landslideAlerts, mainShock,
    events: [],
  };

  // Scripted events anchored at `atTick: 0` (hazard onset, seismic main shock) describe the moment the
  // hazard BEGINS — they belong to the initial state itself, not to the first `advanceTick` call (whose
  // `tick` is already 1). Applied here, once, so the onset's own casualty step / incident report / event
  // log entry actually happens instead of being silently skipped by the tick-1-vs-atTick-0 mismatch.
  const onsetRng = createRng(`${hazard}:${seed}:onset`);
  const onsetEvents: SimulationEventRecord[] = [];
  const recordOnsetEvent: (e: Omit<SimulationEventRecord, 'tick' | 'at'>) => void = (e) => {
    onsetEvents.push({ ...e, tick: 0, at: state.at });
  };
  for (const scripted of getScriptedEvents(hazard)) {
    if (scripted.atTick === 0) scripted.apply({ state, rng: onsetRng, tick: 0, recordEvent: recordOnsetEvent });
  }
  state.events.push(...onsetEvents);

  return state;
}

export { createRng };
export type { Rng };
