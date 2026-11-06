import type { HazardMode } from '@shared';
import type { SimulationState, SimulationEventRecord } from './types.js';
import type { Rng } from './rng.js';
import { rngInt } from './rng.js';
import { seismicRescueEfficacy } from './realism.js';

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

/** Marks a connecting road blocked/cleared and keeps every village's own cut-off/ETA status in lock
 * step with it (same transition) — the one place any road's `status` may change, whether from a
 * scripted event or the continuous landslide-clearance rule in rules.ts. A village is cut off only
 * once ALL of its own access roads (`accessRoadIds`, assigned once at init by real distance — see
 * `assignAccessRoads` in state.ts) are blocked, so this now falls gradually, village by village, as
 * roads reopen — not a single scenario-wide flag flipping all villages together. */
export function setRoadStatus(state: SimulationState, roadId: string, status: 'open' | 'damaged' | 'blocked', tick: number) {
  const road = state.roads.find((r) => r.id === roadId);
  if (!road) return;
  road.status = status;
  if (status === 'blocked') road.blockedAtTick = tick;
  if (status === 'open') road.clearedAtTick = tick;
  for (const v of state.villages) {
    if (v.accessRoadIds.length === 0) continue;
    const blockedAccess = v.accessRoadIds.filter((id) => state.roads.find((r) => r.id === id)?.status === 'blocked');
    v.cutOff = blockedAccess.length === v.accessRoadIds.length;
    v.etaHrs = Math.max(1, blockedAccess.length * 2 + (v.cutOff ? 1 : 0));
  }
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
      // `missing` ever changes downward other than `stepCasualties` below.
      village.missing = Math.max(0, village.missing - Math.min(village.missing, Math.ceil(give * 0.3)));
    }
    recordEvent({ kind: 'team.rescue', entityType: 'NdrfTeam', entityId: team.id, data: { give } });
  }
}

/** The ONLY place `casualties` increases — a share of each village's currently-missing pool is
 * confirmed dead at a dramatic shock moment (breach, landslide, landfall, main shock, a strong
 * aftershock). `missing` only ever falls (here, or via a rescue resolving a case alive); `casualties`
 * only ever rises — together they give "casualties step up at events, missing falls as people are
 * found" exactly as specified, with every unit accounted for in one of the two pools. */
export function stepCasualties(state: SimulationState, share: number, recordEvent: EventCtx['recordEvent']) {
  for (const v of state.villages) {
    const delta = Math.max(0, Math.round(v.missing * share));
    if (delta <= 0) continue;
    v.missing -= delta;
    v.casualties += delta;
    recordEvent({ kind: 'casualty.confirmed', entityType: 'Village', entityId: v.id, data: { delta } });
  }
}

const ONSET: ScriptedEvent[] = [
  {
    atTick: 0, kind: 'hazard.onset',
    apply: ({ state, recordEvent }) => { recordEvent({ kind: 'hazard.onset', entityType: 'Scenario', data: { hazard: state.hazard } }); },
  },
];

// Wind-speed/evacuation/utilities dynamics for cyclone are continuous (simulation/rules.ts's
// advanceCycloneDynamics) — these scripted entries are now narrative markers plus the genuinely
// discrete, instantaneous moments (landfall itself, a specific set of roads failing, a rescue surge).
const CYCLONE: ScriptedEvent[] = [
  ...ONSET,
  { atTick: 20, kind: 'warning', apply: ({ recordEvent }) => recordEvent({ kind: 'warning', entityType: 'Scenario', data: {} }) },
  { atTick: 80, kind: 'evacuation_underway', apply: ({ recordEvent }) => recordEvent({ kind: 'evacuation_underway', entityType: 'Scenario', data: {} }) },
  { atTick: 180, kind: 'landfall', apply: ({ state, recordEvent }) => { stepCasualties(state, 0.25, recordEvent); recordEvent({ kind: 'landfall', entityType: 'Scenario', data: {} }); } },
  { atTick: 220, kind: 'roads_blocked', apply: ({ state, tick }) => { for (const r of state.roads.slice(0, Math.max(1, Math.ceil(state.roads.length / 2)))) setRoadStatus(state, r.id, 'blocked', tick); } },
  { atTick: 320, kind: 'rescue_peak', apply: ({ state, tick, recordEvent }) => { rescueAtVillages(state, 60, tick, recordEvent); stepCasualties(state, 0.1, recordEvent); } },
  { atTick: 500, kind: 'relief', apply: ({ state }) => { for (const v of state.villages.slice(0, Math.ceil(state.villages.length / 2))) v.reliefDelivered = true; } },
  { atTick: 700, kind: 'restoration', apply: ({ state, tick }) => { for (const r of state.roads) if (r.status === 'blocked') setRoadStatus(state, r.id, 'open', tick); } },
];

// River level/inundated area are continuous (advanceFloodHydrology) — `breach` is the scripted
// "landslide-dam surge": a sudden upstream release riding on top of the smooth hydrograph, not a
// flat state override, so the curve still looks like one hydrograph rather than two unrelated jumps.
const FLOOD: ScriptedEvent[] = [
  ...ONSET,
  { atTick: 30, kind: 'rising_river', apply: ({ recordEvent }) => recordEvent({ kind: 'rising_river', entityType: 'Scenario', data: {} }) },
  {
    atTick: 120, kind: 'breach',
    apply: ({ state, recordEvent }) => {
      if (state.riverLevel) state.riverLevel.surge = 1; // decays over the following ticks in advanceFloodHydrology
      stepCasualties(state, 0.2, recordEvent);
      recordEvent({ kind: 'breach', entityType: 'Scenario', data: { cause: 'upstream landslide dam release' } });
    },
  },
  { atTick: 160, kind: 'inundation', apply: ({ state, tick, recordEvent }) => { for (const r of state.roads.slice(0, 1)) setRoadStatus(state, r.id, 'blocked', tick); recordEvent({ kind: 'inundation', entityType: 'Scenario', data: {} }); } },
  { atTick: 300, kind: 'rescue', apply: ({ state, tick, recordEvent }) => { rescueAtVillages(state, 45, tick, recordEvent); stepCasualties(state, 0.1, recordEvent); } },
  { atTick: 450, kind: 'camps', apply: ({ state }) => { for (const c of state.reliefCamps) c.washCompliant = true; } },
  { atTick: 650, kind: 'recede', apply: ({ state, tick, recordEvent }) => { for (const r of state.roads) if (r.status === 'blocked') setRoadStatus(state, r.id, 'open', tick); recordEvent({ kind: 'recede', entityType: 'Scenario', data: {} }); } },
];

// Road clearance is continuous (advanceLandslideDynamics) — `clearance`/`clearance_complete` are now
// narrative markers only; the roads themselves reopen one at a time, probabilistically, not in two lumps.
const LANDSLIDE: ScriptedEvent[] = [
  ...ONSET,
  { atTick: 40, kind: 'rain', apply: ({ recordEvent }) => recordEvent({ kind: 'rain', entityType: 'Scenario', data: {} }) },
  { atTick: 100, kind: 'slides', apply: ({ state, tick, recordEvent }) => { for (const r of state.roads) setRoadStatus(state, r.id, 'blocked', tick); stepCasualties(state, 0.15, recordEvent); } },
  { atTick: 160, kind: 'roads_cut', apply: ({ state, tick, recordEvent }) => evacuateVillages(state, 0.3, tick, recordEvent) },
  { atTick: 280, kind: 'stranded_rescue', apply: ({ state, tick, recordEvent }) => rescueAtVillages(state, 25, tick, recordEvent) },
  { atTick: 480, kind: 'clearance_underway', apply: ({ recordEvent }) => recordEvent({ kind: 'clearance_underway', entityType: 'Scenario', data: {} }) },
];

// Aftershocks are continuous (advanceSeismicDynamics's Omori-law generator in rules.ts) — only the
// main shock itself and the two scripted rescue waves stay as discrete entries here.
const SEISMIC: ScriptedEvent[] = [
  { atTick: 0, kind: 'main_shock', apply: ({ state, recordEvent }) => { recordEvent({ kind: 'main_shock', entityType: 'Scenario', data: { hazard: state.hazard } }); stepCasualties(state, 0.3, recordEvent); } },
  { atTick: 50, kind: 'collapses', apply: ({ state, tick }) => { for (const r of state.roads.slice(0, 1)) setRoadStatus(state, r.id, 'damaged', tick); } },
  { atTick: 110, kind: 'search_and_rescue', apply: ({ state, tick, recordEvent }) => rescueAtVillages(state, Math.round(35 * seismicRescueEfficacy(tick, state.onsetTick)), tick, recordEvent) },
  { atTick: 550, kind: 'more_rescue', apply: ({ state, tick, recordEvent }) => rescueAtVillages(state, Math.round(20 * seismicRescueEfficacy(tick, state.onsetTick)), tick, recordEvent) },
  { atTick: 850, kind: 'camps', apply: ({ state }) => { for (const c of state.reliefCamps) c.washCompliant = true; } },
];

const SCRIPTS: Record<HazardMode, ScriptedEvent[]> = { cyclone: CYCLONE, flood: FLOOD, landslide: LANDSLIDE, seismic: SEISMIC };

export function getScriptedEvents(hazard: HazardMode): ScriptedEvent[] {
  return SCRIPTS[hazard];
}

export { rngInt };
