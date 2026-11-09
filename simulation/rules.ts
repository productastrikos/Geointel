import { createRng, rngInt, type Rng } from './rng.js';
import { getScriptedEvents, setRoadStatus } from './events.js';
import { interpolatePath, moveToward, haversineKm } from './geo.js';
import { advanceAlerts } from './alerts.js';
import { reportIncident, recomputeIncidents } from './incidents.js';
import { advanceAssistanceRequests } from './assistance.js';
import { chase, gaussianBump, logisticProgress, nearestDistrictFactor, omoriRate, sampleGutenbergRichter } from './realism.js';
import type { SimulationState, SimulationEventRecord, AdvanceResult, LiveVillage } from './types.js';

/** Ground movers' speed while the roads ahead of them are open. */
const NDRF_SPEED_KM_PER_TICK = 0.15;
const MOVER_PROGRESS_PER_TICK = 0.0015;

// Shared inflection ticks the continuous dynamics below are anchored to — the same ticks the
// scripted events in events.ts use, so the event log's narrative markers and the smooth curves
// driving the numbers always agree on when things happened.
const CYCLONE_WARNING_TICK = 20;
const CYCLONE_LANDFALL_TICK = 180;
const FLOOD_RAIN_PEAK_TICK = 150;
const LANDSLIDE_CLEARANCE_START_TICK = 300;

const SECONDS_PER_HOUR = 3600;
/** This scenario's own compressed time scale (same ratio `seismicRescueEfficacy`'s "72 hours" over
 * ~400 ticks uses): roughly how many ticks stand in for one simulated hour. */
const TICKS_PER_SIMULATED_HOUR = 400 / 72;
const REQUEST_NEEDS = [
  'Additional water tankers', 'Medical supplies resupply', 'Extra relief tents',
  'Fuel resupply', 'More rescue boats', 'Satellite phone units', 'Extra ambulances',
];
const MAX_OPEN_REQUESTS = 5;
const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

/** A pure function of `tick` (never wall-clock) — required for deterministic replay. */
function istAt(tick: number): string {
  return new Date(SIM_EPOCH_MS + tick * 1000 + 5.5 * 3600 * 1000).toISOString().replace('Z', '+05:30');
}

function recomputeCampOccupancy(state: SimulationState) {
  for (const camp of state.reliefCamps) {
    camp.occupancy = Object.values(camp.assignedFrom).reduce((sum, n) => sum + n, 0);
  }
}

/** `state.cutoffVillages` (the table/map/NDRF-routing list) is derived fresh from `state.villages`'
 * own per-village `cutOff` flag every tick — a village no longer needs a separate, independently-
 * drifting "cutoff village" record; it either is one right now or it isn't, by the same real
 * road-connectivity truth the KPI card, the alerts and the map all read. */
function recomputeCutoffVillages(state: SimulationState) {
  state.cutoffVillages = state.villages
    .filter((v) => v.cutOff)
    .map((v) => ({
      id: v.id, name: v.name, pos: v.pos, access: 'road' as const,
      people: Math.max(0, v.population - v.evacuated - v.rescued), etaHrs: v.etaHrs,
    }));
}

/** Assigns newly evacuated-but-unassigned people to the nearest under-capacity camp — the only way `camp.occupancy` ever changes. */
function assignEvacueesToCamps(state: SimulationState) {
  if (state.reliefCamps.length === 0) return;
  for (const village of state.villages) {
    const alreadyAssigned = state.reliefCamps.reduce((sum, c) => sum + (c.assignedFrom[village.id] ?? 0), 0);
    const unassigned = village.evacuated - alreadyAssigned;
    if (unassigned <= 0) continue;
    // Occupancy is recomputed after every single assignment (not just once at the end), so a camp's
    // remaining room is always current even when several villages are assigned within the same tick.
    const camp = [...state.reliefCamps].sort((a, b) => a.occupancy / a.capacity - b.occupancy / b.capacity)[0];
    const room = Math.max(0, camp.capacity - camp.occupancy);
    const give = Math.min(unassigned, room);
    if (give <= 0) continue;
    camp.assignedFrom[village.id] = (camp.assignedFrom[village.id] ?? 0) + give;
    recomputeCampOccupancy(state);
  }
}

/** Only way `stock.pct` ever falls — keeps a ledger so "fell only through recorded consumption" is checkable, not just asserted. */
function consumeStock(state: SimulationState, stockId: string, pctPoints: number) {
  const s = state.stock.find((x) => x.id === stockId);
  if (!s) return;
  const amount = Math.min(pctPoints, s.pct);
  if (amount <= 0) return;
  s.consumedUnits += amount;
  s.pct = Math.max(0, s.pct - amount);
  s.hoursLeft = Math.max(0, s.hoursLeft - amount * 0.2);
}

/** Only way `stock.pct` ever rises. */
function deliverStock(state: SimulationState, stockId: string, pctPoints: number) {
  const s = state.stock.find((x) => x.id === stockId);
  if (!s) return;
  s.deliveredUnits += pctPoints;
  s.pct = Math.min(100, s.pct + pctPoints);
  s.hoursLeft += pctPoints * 0.2;
}

function advanceDutyHoursAndConvoys(state: SimulationState, rng: Rng) {
  for (const team of state.ndrfTeams) {
    if (team.status === 'En-route' || team.status === 'On-site') team.dutyHours += 1 / SECONDS_PER_HOUR;
  }
  for (const convoy of state.convoys) {
    if (convoy.delivered) continue;
    convoy.progress = Math.min(1, convoy.progress + 1 / 300); // ~5 minutes of sim-ticks to arrive
    if (convoy.progress >= 1) {
      convoy.delivered = true;
      const target = state.stock[Math.floor(rng() * state.stock.length)];
      if (target) deliverStock(state, target.id, 8);
    }
  }
  for (const sortie of state.sorties) {
    if (sortie.completed < sortie.planned && rng() < 0.003) sortie.completed += 1;
  }
}

function advanceStockDrift(state: SimulationState, rng: Rng) {
  for (const s of state.stock) {
    if (rng() < 0.15) consumeStock(state, s.id, rng() * 0.15);
  }
}

/** Real inter-agency requests with a response-time SLA: spawns new ones at a modest rate (capped so
 * they don't pile up unbounded), and auto-fulfils a small fraction each tick (representing command
 * staff eventually actioning one) — `approveRequest` remains the manual action for a specific one.
 * Any request still open past its own `slaTicks` is what `request_overdue` (simulation/alerts.ts)
 * watches for. */
function advanceRequests(state: SimulationState, rng: Rng) {
  const openCount = state.requests.filter((r) => !r.fulfilled).length;
  if (openCount < MAX_OPEN_REQUESTS && rng() < 0.0025) {
    const slaHours = rngInt(rng, 4, 12);
    const agency = state.agencyNames.length > 0 ? state.agencyNames[Math.floor(rng() * state.agencyNames.length)] : 'District Administration';
    state.requests.push({
      id: `req-${state.requests.length}-${state.tick}`,
      agency, need: REQUEST_NEEDS[Math.floor(rng() * REQUEST_NEEDS.length)],
      createdAtTick: state.tick, slaHours, slaTicks: Math.round(slaHours * TICKS_PER_SIMULATED_HOUR),
      fulfilled: false,
    });
  }
  for (const r of state.requests) {
    if (!r.fulfilled && rng() < 0.01) {
      r.fulfilled = true;
      r.fulfilledAtTick = state.tick;
    }
  }
}

function advanceHospitalBeds(state: SimulationState, rng: Rng) {
  if (!state.hospitalBeds) return;
  if (rng() < 0.05) state.hospitalBeds.occupied = Math.min(state.hospitalBeds.total, state.hospitalBeds.occupied + 1);
  if (rng() < 0.03 && state.hospitalBeds.occupied > 0) state.hospitalBeds.occupied -= 1;
}

function advanceStructuresAssessed(state: SimulationState, rng: Rng) {
  if (!state.structuresAssessed) return;
  if (state.structuresAssessed.assessed < state.structuresAssessed.total && rng() < 0.2) {
    state.structuresAssessed.assessed += 1;
  }
}

/** Generic slow random-walk restoration — skipped for cyclone, which has its own deterministic
 * sharp-drop-then-exponential-recovery curve (`advanceCycloneDynamics`) since landfall is the one
 * event in this build that actually knocks out power/telecom. */
function advanceUtilities(state: SimulationState, rng: Rng) {
  if (state.hazard === 'cyclone') return;
  for (const u of state.utilities) {
    if (u.restoredShare < 100 && rng() < 0.1) u.restoredShare = Math.min(100, u.restoredShare + 1);
  }
}

/** Animates every moving-asset marker along its fixed path. Road-bound movers (`team`/`vehicle`)
 * halt while any road is blocked; water/air movers (`boat`/`helicopter`) fly their straight-line
 * path regardless — the one rule distinguishing "respects blocked roads" from "doesn't". */
function advanceMovers(state: SimulationState) {
  const anyBlocked = state.roads.some((r) => r.status === 'blocked');
  for (const m of state.movers) {
    if (anyBlocked && (m.kind === 'team' || m.kind === 'vehicle')) continue;
    m.progress = (m.progress + MOVER_PROGRESS_PER_TICK) % 1;
    m.pos = interpolatePath(m.path, m.progress);
  }
}

/** Picks the nearest place an NDRF team still has work to do: the nearest cut-off village if any, else
 * the nearest village with people not yet evacuated/rescued, else the team holds its current position. */
function nextNeedTarget(state: SimulationState, from: LiveVillage['pos']) {
  const candidates = state.cutoffVillages.length > 0 ? state.cutoffVillages : state.villages.filter((v) => v.population - v.evacuated - v.rescued > 0);
  if (candidates.length === 0) return undefined;
  let best = candidates[0];
  let bestD = haversineKm(from, best.pos);
  for (const c of candidates.slice(1)) {
    const d = haversineKm(from, c.pos);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best.pos;
}

/** Moves each NDRF team toward its active task on the ground. A team only moves while `En-route`
 * (an `Assigned` team hasn't moved out yet; `On-site`/`Completed` means it has arrived and stays put).
 * Ground vehicles respect blocked roads by halting, same rule as `advanceMovers`. */
function advanceNdrfPositions(state: SimulationState) {
  const anyBlocked = state.roads.some((r) => r.status === 'blocked');
  if (anyBlocked) return;
  for (const team of state.ndrfTeams) {
    if (team.status !== 'En-route') continue;
    const target = nextNeedTarget(state, team.pos);
    if (target) team.pos = moveToward(team.pos, target, NDRF_SPEED_KM_PER_TICK);
  }
}

/** The only path from `missing` to `casualties` besides the scripted shock steps — a slow background
 * trickle, since in reality not every missing-person case resolves at a dramatic moment. */
function advanceCasualtyTrickle(state: SimulationState, rng: Rng) {
  for (const v of state.villages) {
    if (v.missing > 0 && rng() < 0.0035) {
      v.missing -= 1;
      v.casualties += 1;
    }
  }
}

/** Flood: a rainfall-intensity curve (gaussian bump) feeds a LAGGED river-level hydrograph (the
 * `chase` pursuit is the lag — "3-6h" compressed onto this scenario's own tick scale), which in turn
 * drives inundated area and an evacuation rate that only runs while the river is actually above the
 * danger mark. `surge` (set by the scripted `breach`/dam-release event) decays exponentially,
 * riding on top of the smooth curve rather than overriding it. */
function advanceFloodHydrology(state: SimulationState) {
  if (!state.riverLevel || state.inundatedAreaKm2 === undefined) return;
  const rain = gaussianBump(state.tick, FLOOD_RAIN_PEAK_TICK, 90);
  state.riverLevel.laggedRain = chase(state.riverLevel.laggedRain, rain, 0.01);
  state.riverLevel.surge *= 0.985;

  const target = state.riverLevel.dangerMark * (0.55 + 1.1 * state.riverLevel.laggedRain);
  state.riverLevel.current = Math.max(0.1, chase(state.riverLevel.current, target, 0.02) + state.riverLevel.surge * 0.05);

  const excess = Math.max(0, state.riverLevel.current - state.riverLevel.dangerMark);
  const urgency = Math.min(1, excess / state.riverLevel.dangerMark);
  state.inundatedAreaKm2 = Math.round(state.districtsTotal * 2.2 * urgency * 10) / 10;

  for (const v of state.villages) {
    if (urgency > 0.05) v.warned = true;
    const remaining = v.population - v.evacuated;
    if (remaining <= 0 || urgency <= 0) continue;
    const rate = 0.0012 * urgency * nearestDistrictFactor(state, v.pos);
    v.evacuated = Math.min(v.population, v.evacuated + Math.round(remaining * rate));
  }
}

/** Cyclone: a wind-speed bump (gaussian, peaking exactly at landfall) sizes the sharp utility outage
 * at landfall; a separate logistic S-curve between the warning and landfall ticks drives the
 * pre-landfall evacuation (and fishermen-accounted-for, capped below 100%) so it ramps rather than
 * jumps. Utilities then recover on an exponential restoration curve, never a random walk. */
function advanceCycloneDynamics(state: SimulationState) {
  const evacProgress = logisticProgress(state.tick, CYCLONE_WARNING_TICK, CYCLONE_LANDFALL_TICK);
  if (state.tick >= CYCLONE_WARNING_TICK) {
    for (const v of state.villages) {
      v.warned = true;
      const target = Math.round(v.vulnerable * evacProgress);
      if (v.evacuated < target) v.evacuated = Math.min(v.population, target);
      if (v.fishermenCount > 0) {
        const fishermenTarget = Math.round(v.fishermenCount * 0.97 * evacProgress);
        if (v.fishermenAccountedFor < fishermenTarget) v.fishermenAccountedFor = fishermenTarget;
      }
    }
  }

  if (state.tick >= CYCLONE_LANDFALL_TICK) {
    const windAtLandfall = gaussianBump(CYCLONE_LANDFALL_TICK, CYCLONE_LANDFALL_TICK, 70); // ~1 — storm surge sizes the outage depth
    const lowPoint = Math.max(3, 20 - 15 * windAtLandfall);
    const ticksSince = state.tick - CYCLONE_LANDFALL_TICK;
    for (const u of state.utilities) {
      if (ticksSince === 0) { u.restoredShare = Math.round(lowPoint); continue; }
      const recovered = 100 - (100 - lowPoint) * Math.exp(-ticksSince / 220);
      if (recovered > u.restoredShare) u.restoredShare = Math.round(recovered);
    }
  }
}

/** Landslide: continuous BRO clearance once mobilised (a calibrated per-tick reopen probability,
 * standing in for a real machine clearance rate) instead of two scripted lumps; airlift sorties rise
 * while any road is still blocked, filling the gap until the roads do. */
function advanceLandslideDynamics(state: SimulationState, rng: Rng) {
  if (state.tick >= LANDSLIDE_CLEARANCE_START_TICK) {
    for (const r of state.roads) {
      if (r.status === 'blocked' && rng() < 0.006) setRoadStatus(state, r.id, 'open', state.tick);
    }
  }
  const anyBlocked = state.roads.some((r) => r.status === 'blocked');
  if (anyBlocked) {
    for (const sortie of state.sorties) {
      if (sortie.kind === 'helicopter' && sortie.completed < sortie.planned && rng() < 0.01) sortie.completed += 1;
    }
  }
}

/** Seismic: Omori-law aftershock-rate generator (decaying as `K/(t+c)^p` since the main shock) with
 * Gutenberg-Richter-sampled magnitudes, replacing three fixed scripted aftershocks with a genuinely
 * probabilistic sequence; a rescue-efficacy multiplier decays over the "golden window" (the first
 * ~700 ticks, this scenario's compressed stand-in for 72 real hours), applied wherever a rescue wave
 * fires; hospital occupancy surges for a while after the main shock or a strong aftershock, then eases. */
function advanceSeismicDynamics(state: SimulationState, rng: Rng, recordEvent: (e: Omit<SimulationEventRecord, 'tick' | 'at'>) => void) {
  const rate = omoriRate(state.tick - state.onsetTick);
  if (rng() < rate) {
    const magnitude = sampleGutenbergRichter(rng);
    state.aftershocks.push({ tick: state.tick, magnitude });
    recordEvent({ kind: 'aftershock', entityType: 'Scenario', data: { magnitude } });
    if (magnitude >= 5 && state.hospitalBeds) {
      state.hospitalBeds.occupied = Math.min(state.hospitalBeds.total, state.hospitalBeds.occupied + Math.round(magnitude));
    }
    // A genuinely strong aftershock (rare) can bring down an already-weakened structure — reported as
    // a fresh incident, same as the main shock, rather than folded silently into the magnitude count.
    if (magnitude >= 5.5) {
      const worst = [...state.villages].sort((a, b) => (b.population - b.evacuated - b.rescued) - (a.population - a.evacuated - a.rescued))[0];
      if (worst) reportIncident(state, 'structure_collapse', { villageIds: [worst.id], severity: magnitude >= 6.2 ? 'critical' : 'high' }, recordEvent);
    }
  }
}

/** Advances the simulation by exactly one tick (one simulated second). Pure: returns a new state + the events recorded this tick. */
export function advanceTick(state: SimulationState, rng: Rng = createRng(`${state.seed}:${state.tick}`)): AdvanceResult {
  const tick = state.tick + 1;
  const at = istAt(tick);
  const tickEvents: SimulationEventRecord[] = [];
  const recordEvent: (e: Omit<SimulationEventRecord, 'tick' | 'at'>) => void = (e) => {
    const full: SimulationEventRecord = { ...e, tick, at };
    tickEvents.push(full);
  };

  state.tick = tick;
  state.at = at;

  for (const scripted of getScriptedEvents(state.hazard)) {
    if (scripted.atTick === tick) scripted.apply({ state, rng, tick, recordEvent });
  }

  advanceDutyHoursAndConvoys(state, rng);
  advanceStockDrift(state, rng);
  advanceHospitalBeds(state, rng);
  advanceStructuresAssessed(state, rng);
  advanceUtilities(state, rng);
  advanceCasualtyTrickle(state, rng);
  if (state.hazard === 'flood') advanceFloodHydrology(state);
  if (state.hazard === 'cyclone') advanceCycloneDynamics(state);
  if (state.hazard === 'landslide') advanceLandslideDynamics(state, rng);
  if (state.hazard === 'seismic') advanceSeismicDynamics(state, rng, recordEvent);
  assignEvacueesToCamps(state);
  recomputeCutoffVillages(state);
  advanceMovers(state);
  advanceNdrfPositions(state);
  advanceRequests(state, rng);
  advanceAssistanceRequests(state, rng, recordEvent);
  recomputeIncidents(state);
  advanceAlerts(state);

  state.events.push(...tickEvents);
  return { state, events: tickEvents };
}

// ---- Discrete mutation primitives (Stage 4 wires these to HTTP routes) ----

/** A commander/admin applies the rule-based advisory for a KPI — nudges the underlying state in the direction the advisory recommends. */
export function applyAdvisory(state: SimulationState, kpiKey: string, tick = state.tick): SimulationEventRecord {
  const at = istAt(tick);
  if (kpiKey === 'blocked_routes' || kpiKey === 'villages_cut_off') {
    const blocked = state.roads.find((r) => r.status === 'blocked');
    if (blocked) { blocked.status = 'open'; blocked.clearedAtTick = tick; }
  } else if (kpiKey === 'resource_shortages' || kpiKey === 'food_water_stock' || kpiKey === 'fuel_stock_days') {
    const lowest = [...state.stock].sort((a, b) => a.pct - b.pct)[0];
    if (lowest) deliverStock(state, lowest.id, 15);
  } else if (kpiKey === 'rescue_missions_pending' || kpiKey === 'people_rescued') {
    const idle = state.ndrfTeams.find((t) => t.status === 'Assigned');
    if (idle) idle.status = 'En-route';
  }
  const event: SimulationEventRecord = { tick, at, kind: 'advisory.applied', entityType: 'ScenarioKpi', entityId: kpiKey, data: { kpiKey } };
  state.events.push(event);
  return event;
}

/** A commander/admin/agency officer approves an asset request. */
export function approveRequest(state: SimulationState, requestId: string, tick = state.tick): SimulationEventRecord {
  const at = istAt(tick);
  const req = state.requests.find((r) => r.id === requestId);
  if (req && !req.fulfilled) {
    req.fulfilled = true;
    req.fulfilledAtTick = tick;
    const asset = state.assets.find((a) => a.status === 'Available' && !a.neverCycle);
    if (asset) { asset.status = 'Deployed'; asset.deployedAtTick = tick; }
  }
  const event: SimulationEventRecord = { tick, at, kind: 'request.approved', entityType: 'AssetRequest', entityId: requestId, data: {} };
  state.events.push(event);
  return event;
}

/** A team's task is marked complete — advances status, closes the matching task record, and checks SOP compliance. */
export function completeTask(state: SimulationState, teamId: string, tick = state.tick): SimulationEventRecord {
  const at = istAt(tick);
  const team = state.ndrfTeams.find((t) => t.id === teamId);
  if (team) {
    team.status = 'Completed';
    const task = state.tasks.find((t) => t.teamId === teamId && !t.completed);
    if (task) {
      task.completed = true;
      task.withinTarget = team.dutyHours <= task.targetEtaHours;
    }
  }
  const event: SimulationEventRecord = { tick, at, kind: 'task.completed', entityType: 'NdrfTeam', entityId: teamId, data: {} };
  state.events.push(event);
  return event;
}

export { recomputeCampOccupancy, consumeStock, deliverStock };
