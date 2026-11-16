import type {
  Sensor, InfraLink, InfraPoint, Asset, StockItem, NdrfTeam, Convoy, SettlementPoint, MovingAsset,
  EmergencyCallRecord,
} from '@shared';
import type { SimulationState } from '@simulation';

/** Converts the engine's live entity shapes back to the exact wire types `ScenarioData` expects. */

export function sensorsToWire(state: SimulationState): Sensor[] {
  return state.sensors.map((s) => ({ id: s.id, kind: s.kind, name: s.name, status: s.status, reading: s.reading, pos: s.pos }));
}

export function roadsToWire(state: SimulationState): InfraLink[] {
  return state.roads.map((r) => ({ id: r.id, kind: r.kind, name: r.name, status: r.status, path: r.path }));
}

export function infraPointsToWire(state: SimulationState): InfraPoint[] {
  return state.infraPoints.map((p) => ({ id: p.id, kind: p.kind, name: p.name, status: p.status, pos: p.pos }));
}

export function assetsToWire(state: SimulationState): Asset[] {
  return state.assets.map((a) => ({
    id: a.id, name: a.name, category: a.category, status: a.status, pos: a.pos,
    owner: a.owner, custodian: a.custodian, requestableBy: a.requestableBy, qty: a.qty, moverId: a.moverId,
  }));
}

export function stockToWire(state: SimulationState): StockItem[] {
  return state.stock.map((s) => ({ id: s.id, name: s.name, pct: s.pct, hoursLeft: s.hoursLeft, tone: s.tone }));
}

export function ndrfTeamsToWire(state: SimulationState): NdrfTeam[] {
  return state.ndrfTeams.map((t) => ({
    id: t.id, battalion: t.battalion, pos: t.pos, responseHrs: t.responseHrs, strength: t.strength,
    specialisation: t.specialisation, equipment: t.equipment, task: t.task, status: t.status, rescues: t.rescues,
    assignedIncidentId: t.assignedIncidentId, etaHours: t.etaHours,
  }));
}

/** `state.movers` starts as a copy of the baseline's moving assets and gains new entries at runtime
 * (an assistance mission's asset gliding to an incident) — wiring this instead of the static baseline
 * list is what lets a mission marker actually appear on the map. */
export function moversToWire(state: SimulationState): MovingAsset[] {
  return state.movers.map((m) => ({
    id: m.id, kind: m.kind, name: m.name, path: m.path, pos: m.pos,
    destination: m.destination, legLabel: m.legLabel, stalled: m.stalled, etaMinutes: m.etaMinutes,
  }));
}

export function emergencyCallsToWire(state: SimulationState): EmergencyCallRecord[] {
  return state.emergencyCalls.map((c) => ({
    id: c.id, area: c.area, type: c.type, pos: c.pos,
    receivedAtTick: c.receivedAtTick, answered: c.answered, answeredAtTick: c.answeredAtTick,
  }));
}

export function convoysToWire(state: SimulationState): Convoy[] {
  return state.convoys.map((c) => ({ id: c.id, origin: c.origin, destination: c.destination, eta: c.eta, load: c.load, pos: c.pos }));
}

export function cutoffVillagesToWire(state: SimulationState): SimulationState['cutoffVillages'] {
  // LiveCutoffVillage is a plain alias of the wire CutoffVillage type — pass through.
  // `cutOff` flag on villages (derived from blocked-road state) is what actually drives this list's
  // membership upstream in rules.ts; the static baseline rows are not re-filtered here.
  return state.cutoffVillages;
}

/**
 * Settlements are reconstructed from three live-tracked sources: villages/towns (`state.villages`),
 * shelters (`state.reliefCamps`, whose `occupancy` is an absolute headcount — converted to the
 * percentage-of-capacity the UI expects), plus hospitals, which the engine only tracks in aggregate
 * (`state.hospitalBeds`) and not per-building, so those rows pass through unchanged from the baseline.
 */
export function settlementsToWire(state: SimulationState, baselineHospitals: SettlementPoint[]): SettlementPoint[] {
  const villages: SettlementPoint[] = state.villages.map((v) => ({
    id: v.id, name: v.name, pos: v.pos, kind: v.kind, population: v.population, occupancy: undefined,
  }));
  const camps: SettlementPoint[] = state.reliefCamps.map((c) => ({
    id: c.id, name: c.name, pos: c.pos, kind: 'shelter', population: c.capacity,
    occupancy: c.capacity > 0 ? Math.round((100 * c.occupancy) / c.capacity) : 0,
  }));
  return [...villages, ...camps, ...baselineHospitals];
}
