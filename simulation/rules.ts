import { createRng, type Rng } from './rng.js';
import { getScriptedEvents } from './events.js';
import { interpolatePath, moveToward, haversineKm } from './geo.js';
import type { SimulationState, SimulationEventRecord, AdvanceResult, LiveVillage } from './types.js';

/** Ground movers' speed while the roads ahead of them are open. */
const NDRF_SPEED_KM_PER_TICK = 0.15;
const MOVER_PROGRESS_PER_TICK = 0.0015;

const SECONDS_PER_HOUR = 3600;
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

function advanceUtilities(state: SimulationState, rng: Rng) {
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
  assignEvacueesToCamps(state);
  advanceMovers(state);
  advanceNdrfPositions(state);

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
