import type { HazardMode } from '@shared';
import type { SimulationState, SimulationEventRecord } from './types.js';
import type { Rng } from './rng.js';
import { rngInt } from './rng.js';

export interface EventCtx {
  state: SimulationState;
  rng: Rng;
  tick: number;
  recordEvent: (e: Omit<SimulationEventRecord, 'tick' | 'at'>) => void;
}

export interface ScriptedEvent {
  atTick: number;
  kind: string;
  apply: (ctx: EventCtx) => void;
}

/** Marks a connecting road blocked/cleared and keeps cut-off villages, ETA and the road's own numbers in lock-step (same transition). */
function setRoadStatus(state: SimulationState, roadId: string, status: 'open' | 'damaged' | 'blocked', tick: number) {
  const road = state.roads.find((r) => r.id === roadId);
  if (!road) return;
  road.status = status;
  if (status === 'blocked') road.blockedAtTick = tick;
  if (status === 'open') road.clearedAtTick = tick;
  // Villages are cut off while any of this scenario's roads are blocked — a simple,
  // always-consistent proxy since the fixtures don't model a per-village road graph.
  const anyBlocked = state.roads.some((r) => r.status === 'blocked');
  for (const v of state.villages) v.cutOff = anyBlocked;
  for (const cv of state.cutoffVillages) cv.etaHrs = status === 'blocked' ? cv.etaHrs + 2 : Math.max(1, cv.etaHrs - 1);
}

function evacuateVillages(state: SimulationState, share: number, tick: number, recordEvent: EventCtx['recordEvent']) {
  for (const v of state.villages) {
    const delta = Math.max(0, Math.round((v.population - v.evacuated) * share));
    if (delta <= 0) continue;
    v.evacuated += delta;
    v.warned = true;
    if (state.hazard === 'cyclone') v.fishermenAccountedFor = Math.min(v.fishermenCount, v.fishermenAccountedFor + Math.round(delta * (v.fishermenCount / Math.max(1, v.population))));
    recordEvent({ kind: 'village.evacuated', entityType: 'Village', entityId: v.id, data: { delta, total: v.evacuated } });
  }
}

function rescueAtVillages(state: SimulationState, totalRescues: number, tick: number, recordEvent: EventCtx['recordEvent']) {
  let remaining = totalRescues;
  const teams = state.ndrfTeams.filter((t) => t.status !== 'Completed');
  if (teams.length === 0 || remaining <= 0) return;
  const perTeam = Math.max(1, Math.floor(remaining / teams.length));
  for (const team of teams) {
    const give = Math.min(remaining, perTeam);
    if (give <= 0) break;
    team.rescues += give;
    if (team.firstRescueTick === undefined) {
      team.firstRescueTick = tick;
      recordEvent({ kind: 'rescue.first', entityType: 'NdrfTeam', entityId: team.id, data: { tick } });
    }
    remaining -= give;
    // Attribute the rescue to the village with the largest remaining (population - evacuated - rescued - missing) gap.
    const village = [...state.villages].sort((a, b) => (b.population - b.evacuated - b.rescued - b.missing) - (a.population - a.evacuated - a.rescued - a.missing))[0];
    if (village) {
      village.rescued = Math.min(village.population, village.rescued + give);
      // A share of each rescue resolves an open missing-person case at that village — the only way
      // `missing` ever changes, and only downward (never reopened).
      village.missing = Math.max(0, village.missing - Math.min(village.missing, Math.ceil(give * 0.3)));
    }
    recordEvent({ kind: 'team.rescue', entityType: 'NdrfTeam', entityId: team.id, data: { give } });
  }
}

const ONSET: ScriptedEvent[] = [
  {
    atTick: 0, kind: 'hazard.onset',
    apply: ({ state, recordEvent }) => { recordEvent({ kind: 'hazard.onset', entityType: 'Scenario', data: { hazard: state.hazard } }); },
  },
];

const CYCLONE: ScriptedEvent[] = [
  ...ONSET,
  { atTick: 20, kind: 'warning', apply: ({ state }) => { for (const v of state.villages) v.warned = true; } },
  { atTick: 80, kind: 'evacuation', apply: ({ state, tick, recordEvent }) => evacuateVillages(state, 0.55, tick, recordEvent) },
  { atTick: 180, kind: 'landfall', apply: ({ recordEvent }) => recordEvent({ kind: 'landfall', entityType: 'Scenario', data: {} }) },
  { atTick: 220, kind: 'roads_blocked', apply: ({ state, tick }) => { for (const r of state.roads.slice(0, Math.max(1, Math.ceil(state.roads.length / 2)))) setRoadStatus(state, r.id, 'blocked', tick); } },
  { atTick: 320, kind: 'rescue_peak', apply: ({ state, tick, recordEvent }) => rescueAtVillages(state, 60, tick, recordEvent) },
  { atTick: 500, kind: 'relief', apply: ({ state }) => { for (const v of state.villages.slice(0, Math.ceil(state.villages.length / 2))) v.reliefDelivered = true; } },
  { atTick: 700, kind: 'restoration', apply: ({ state, tick }) => { for (const r of state.roads) if (r.status === 'blocked') setRoadStatus(state, r.id, 'open', tick); } },
];

const FLOOD: ScriptedEvent[] = [
  ...ONSET,
  { atTick: 30, kind: 'rising_river', apply: ({ state }) => { if (state.riverLevel) state.riverLevel.current += 0.3; } },
  { atTick: 120, kind: 'breach', apply: ({ state, recordEvent }) => { if (state.riverLevel) state.riverLevel.current += 0.5; if (state.inundatedAreaKm2 !== undefined) state.inundatedAreaKm2 += 4; recordEvent({ kind: 'breach', entityType: 'Scenario', data: {} }); } },
  { atTick: 160, kind: 'inundation', apply: ({ state, tick, recordEvent }) => { evacuateVillages(state, 0.4, tick, recordEvent); for (const r of state.roads.slice(0, 1)) setRoadStatus(state, r.id, 'blocked', tick); } },
  { atTick: 300, kind: 'rescue', apply: ({ state, tick, recordEvent }) => rescueAtVillages(state, 45, tick, recordEvent) },
  { atTick: 450, kind: 'camps', apply: ({ state }) => { for (const c of state.reliefCamps) c.washCompliant = true; } },
  { atTick: 650, kind: 'recede', apply: ({ state, tick }) => { if (state.riverLevel) state.riverLevel.current = Math.max(state.riverLevel.dangerMark * 0.6, state.riverLevel.current - 0.6); for (const r of state.roads) if (r.status === 'blocked') setRoadStatus(state, r.id, 'open', tick); } },
];

const LANDSLIDE: ScriptedEvent[] = [
  ...ONSET,
  { atTick: 40, kind: 'rain', apply: () => {} },
  { atTick: 100, kind: 'slides', apply: ({ state, tick }) => { for (const r of state.roads) setRoadStatus(state, r.id, 'blocked', tick); } },
  { atTick: 160, kind: 'roads_cut', apply: ({ state, tick, recordEvent }) => evacuateVillages(state, 0.3, tick, recordEvent) },
  { atTick: 280, kind: 'stranded_rescue', apply: ({ state, tick, recordEvent }) => rescueAtVillages(state, 25, tick, recordEvent) },
  { atTick: 480, kind: 'clearance', apply: ({ state, tick }) => { const r = state.roads[0]; if (r) setRoadStatus(state, r.id, 'open', tick); } },
  { atTick: 650, kind: 'clearance_complete', apply: ({ state, tick }) => { for (const r of state.roads) if (r.status === 'blocked') setRoadStatus(state, r.id, 'open', tick); } },
];

const SEISMIC: ScriptedEvent[] = [
  { atTick: 0, kind: 'main_shock', apply: ({ state, recordEvent }) => { recordEvent({ kind: 'main_shock', entityType: 'Scenario', data: { hazard: state.hazard } }); } },
  { atTick: 50, kind: 'collapses', apply: ({ state, tick }) => { for (const r of state.roads.slice(0, 1)) setRoadStatus(state, r.id, 'damaged', tick); } },
  { atTick: 110, kind: 'search_and_rescue', apply: ({ state, tick, recordEvent }) => rescueAtVillages(state, 35, tick, recordEvent) },
  { atTick: 260, kind: 'aftershock', apply: ({ state, rng, recordEvent, tick }) => { const magnitude = 3.5 + rng() * 2.5; state.aftershocks.push({ tick: tick, magnitude: Math.round(magnitude * 10) / 10 }); recordEvent({ kind: 'aftershock', entityType: 'Scenario', data: { magnitude } }); } },
  { atTick: 420, kind: 'aftershock', apply: ({ state, rng, recordEvent, tick }) => { const magnitude = 3.0 + rng() * 3.0; state.aftershocks.push({ tick: tick, magnitude: Math.round(magnitude * 10) / 10 }); recordEvent({ kind: 'aftershock', entityType: 'Scenario', data: { magnitude } }); } },
  { atTick: 550, kind: 'more_rescue', apply: ({ state, tick, recordEvent }) => rescueAtVillages(state, 20, tick, recordEvent) },
  { atTick: 700, kind: 'aftershock', apply: ({ state, rng, recordEvent, tick }) => { const magnitude = 3.0 + rng() * 2.0; state.aftershocks.push({ tick: tick, magnitude: Math.round(magnitude * 10) / 10 }); recordEvent({ kind: 'aftershock', entityType: 'Scenario', data: { magnitude } }); } },
  { atTick: 850, kind: 'camps', apply: ({ state }) => { for (const c of state.reliefCamps) c.washCompliant = true; } },
];

const SCRIPTS: Record<HazardMode, ScriptedEvent[]> = { cyclone: CYCLONE, flood: FLOOD, landslide: LANDSLIDE, seismic: SEISMIC };

export function getScriptedEvents(hazard: HazardMode): ScriptedEvent[] {
  return SCRIPTS[hazard];
}

export { rngInt };
