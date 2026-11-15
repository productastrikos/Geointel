import type {
  HazardMode, Severity, IncidentRecord, IncidentCounts, IncidentVillageLink, IncidentRoadLink,
  IncidentNearbyHospital, IncidentNearbyCamp, IncidentNearbyResource,
} from '@shared';
import { haversineKm } from './geo.js';
import type { SimulationState, LiveVillage, LiveRoad } from './types.js';

const HAZARD_CODE: Record<HazardMode, string> = { cyclone: 'CYC', flood: 'FLD', landslide: 'LND', seismic: 'SEI' };

/** Configurable per-hazard incident templates — the scenario's own catalogue of what KIND of incident
 * its timeline/rules can report, not a hardcoded recommendation. `agencyMatch` picks the first name in
 * this scenario's own real agency roster (`state.agencyNames`, seeded per hazard) that looks like the
 * right first responder for this incident type; nothing here invents an agency not already in the
 * fixture. */
interface IncidentTemplate {
  type: string;
  typeLabel: string;
  defaultSeverity: Severity;
  agencyMatch: RegExp;
}

const INCIDENT_TEMPLATES: Record<HazardMode, Record<string, IncidentTemplate>> = {
  flood: {
    stranded_people: { type: 'stranded_people', typeLabel: 'Stranded people reported', defaultSeverity: 'high', agencyMatch: /NDRF|SDRF/i },
    inaccessible_village: { type: 'inaccessible_village', typeLabel: 'Village cut off by floodwater', defaultSeverity: 'critical', agencyMatch: /NDRF|SDRF|Administration/i },
    bridge_blocked: { type: 'bridge_blocked', typeLabel: 'Bridge or road blocked by flooding', defaultSeverity: 'medium', agencyMatch: /BRO|Border Roads|PWD/i },
  },
  landslide: {
    trapped_people: { type: 'trapped_people', typeLabel: 'People trapped by landslide', defaultSeverity: 'critical', agencyMatch: /NDRF|SDRF/i },
    road_blocked: { type: 'road_blocked', typeLabel: 'Mountain road blocked', defaultSeverity: 'high', agencyMatch: /BRO|Border Roads|PWD/i },
    settlement_isolated: { type: 'settlement_isolated', typeLabel: 'Settlement isolated by landslide', defaultSeverity: 'high', agencyMatch: /Administration|District/i },
  },
  seismic: {
    structure_collapse: { type: 'structure_collapse', typeLabel: 'Structure collapse reported', defaultSeverity: 'critical', agencyMatch: /NDRF|Fire/i },
    trapped_under_debris: { type: 'trapped_under_debris', typeLabel: 'People trapped under debris, specialist rescue needed', defaultSeverity: 'critical', agencyMatch: /NDRF/i },
  },
  cyclone: {
    coastal_damage: { type: 'coastal_damage', typeLabel: 'Coastal community damage reported', defaultSeverity: 'high', agencyMatch: /Administration|District/i },
    maritime_rescue_needed: { type: 'maritime_rescue_needed', typeLabel: 'Maritime rescue needed', defaultSeverity: 'critical', agencyMatch: /Navy|Coast Guard/i },
    infrastructure_damage: { type: 'infrastructure_damage', typeLabel: 'Infrastructure damaged by storm', defaultSeverity: 'medium', agencyMatch: /PWD|BRO|Border Roads|Administration/i },
  },
};

function pickAgency(state: SimulationState, tmpl: IncidentTemplate): string {
  return state.agencyNames.find((a) => tmpl.agencyMatch.test(a)) ?? state.agencyNames[0] ?? 'District Administration';
}

function anchorPos(state: SimulationState, villageIds: string[], roadIds: string[]): [number, number] {
  const villages = villageIds.map((id) => state.villages.find((v) => v.id === id)).filter((v): v is LiveVillage => !!v);
  if (villages.length > 0) {
    const lat = villages.reduce((s, v) => s + v.pos[0], 0) / villages.length;
    const lng = villages.reduce((s, v) => s + v.pos[1], 0) / villages.length;
    return [lat, lng];
  }
  const road = roadIds.map((id) => state.roads.find((r) => r.id === id)).find((r): r is LiveRoad => !!r);
  if (road && road.path.length > 0) return road.path[Math.floor(road.path.length / 2)];
  return state.districts[0]?.center ?? [0, 0];
}

function linkVillages(state: SimulationState, villageIds: string[]): IncidentVillageLink[] {
  return villageIds
    .map((id) => state.villages.find((v) => v.id === id))
    .filter((v): v is LiveVillage => !!v)
    .map((v) => ({ id: v.id, name: v.name, cutOff: v.cutOff, etaHrs: v.etaHrs, population: v.population }));
}

function linkRoads(state: SimulationState, roadIds: string[]): IncidentRoadLink[] {
  return roadIds
    .map((id) => state.roads.find((r) => r.id === id))
    .filter((r): r is LiveRoad => !!r)
    .map((r) => ({ id: r.id, name: r.name, kind: r.kind, status: r.status }));
}

/** The incident's six separate people-counts — always derived fresh from the same village/camp state
 * the KPIs read (never a second, independently mutable ledger), so this can never disagree with a KPI
 * or another module. `stranded` is everyone in the linked villages not yet evacuated or rescued (stuck
 * in place, whether or not a road also happens to be cut — a flood's boat rescue doesn't care about
 * roads); `requiringMedical` uses each linked village's own unaccounted-for (`missing`) count as the
 * honest proxy available — this build doesn't model per-incident triage; `assisted` is people from
 * these villages currently housed/supplied at a relief camp, distinct from `rescued` (physically
 * extracted) and `evacuated` (left home, whether or not yet at a camp). */
function computeCounts(state: SimulationState, villageIds: string[]): IncidentCounts {
  const villages = villageIds.map((id) => state.villages.find((v) => v.id === id)).filter((v): v is LiveVillage => !!v);
  const affected = villages.reduce((s, v) => s + v.population, 0);
  const stranded = villages.reduce((s, v) => s + Math.max(0, v.population - v.evacuated - v.rescued), 0);
  const rescued = villages.reduce((s, v) => s + v.rescued, 0);
  const evacuated = villages.reduce((s, v) => s + v.evacuated, 0);
  const requiringMedical = villages.reduce((s, v) => s + v.missing, 0);
  const assisted = state.reliefCamps.reduce(
    (s, c) => s + villageIds.reduce((cs, vid) => cs + (c.assignedFrom[vid] ?? 0), 0), 0,
  );
  return { affected, stranded, rescued, evacuated, requiringMedical, assisted };
}

function nearbyHospitals(state: SimulationState, pos: [number, number], n = 2): IncidentNearbyHospital[] {
  return [...state.hospitals]
    .map((h) => ({ id: h.id, name: h.name, pos: h.pos, distanceKm: Math.round(haversineKm(pos, h.pos) * 10) / 10 }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, n);
}

function nearbyCamps(state: SimulationState, pos: [number, number], n = 2): IncidentNearbyCamp[] {
  return [...state.reliefCamps]
    .map((c) => ({
      id: c.id, name: c.name, pos: c.pos, distanceKm: Math.round(haversineKm(pos, c.pos) * 10) / 10,
      capacity: c.capacity, occupancy: c.occupancy,
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, n);
}

function nearbyResources(state: SimulationState, pos: [number, number], n = 3): IncidentNearbyResource[] {
  return [...state.assets]
    .map((a) => ({
      id: a.id, name: a.name, category: a.category, status: a.status,
      distanceKm: Math.round(haversineKm(pos, a.pos) * 10) / 10,
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, n);
}

/** Naming an incident after only the first linked village (the old fallback) is honest for a
 * single-village incident but misleading once several are linked — the Mithapur bug, where a
 * storm-surge-wide incident summing a dozen villages' population still read as "Mithapur" (pop.
 * ~8,400) alone. For 2-3 linked villages, name them all; beyond that, name the largest and say how
 * many others, same honesty the cyclone landfall incident already uses explicitly. */
function defaultPlaceName(state: SimulationState, villageIds: string[], roadIds: string[]): string {
  const villages = villageIds.map((id) => state.villages.find((v) => v.id === id)).filter((v): v is LiveVillage => !!v);
  if (villages.length === 1) return villages[0].name;
  if (villages.length > 1) {
    const sorted = [...villages].sort((a, b) => b.population - a.population);
    return villages.length <= 3
      ? sorted.map((v) => v.name).join(', ')
      : `${sorted[0].name} and ${villages.length - 1} other settlements`;
  }
  return state.roads.find((r) => roadIds.includes(r.id))?.name ?? state.districts[0]?.name ?? 'Unknown location';
}

export interface ReportIncidentOptions {
  villageIds?: string[];
  roadIds?: string[];
  placeName?: string;
  severity?: Severity;
}

/** Creates one new incident record from a configured template — the only place `state.incidents`
 * gains a row. Called by the engine's own scenario timeline (simulation/events.ts) and continuous
 * rules (simulation/rules.ts), never by a user re-entering details: one incident ID is then used
 * everywhere (map, tables, NDRF tasking, After-Action) via `state.incidents`. */
export function reportIncident(
  state: SimulationState,
  type: string,
  opts: ReportIncidentOptions,
  recordEvent: (e: { kind: string; entityType: string; entityId?: string; data: Record<string, unknown> }) => void,
): IncidentRecord {
  const tmpl = INCIDENT_TEMPLATES[state.hazard][type];
  const villageIds = opts.villageIds ?? [];
  const roadIds = opts.roadIds ?? [];
  const pos = anchorPos(state, villageIds, roadIds);
  const placeName = opts.placeName ?? defaultPlaceName(state, villageIds, roadIds);

  state.incidentSeq += 1;
  const record: IncidentRecord = {
    id: `INC-${HAZARD_CODE[state.hazard]}-${String(state.incidentSeq).padStart(4, '0')}`,
    hazard: state.hazard,
    type: tmpl.type,
    typeLabel: tmpl.typeLabel,
    location: { pos, placeName },
    severity: opts.severity ?? tmpl.defaultSeverity,
    reportedAtTick: state.tick,
    reportedAt: state.at,
    reportingAgency: pickAgency(state, tmpl),
    verificationStatus: 'illustrative',
    status: 'open',
    counts: computeCounts(state, villageIds),
    villages: linkVillages(state, villageIds),
    roads: linkRoads(state, roadIds),
    isolatedVillageCount: 0,
    blockedLinkCount: 0,
    hospitals: nearbyHospitals(state, pos),
    camps: nearbyCamps(state, pos),
    resources: nearbyResources(state, pos),
  };
  state.incidents.push(record);
  recordEvent({ kind: 'incident.reported', entityType: 'Incident', entityId: record.id, data: { type: tmpl.type, placeName } });
  return record;
}

/** An incident stays open at least this many ticks regardless of how quickly its underlying condition
 * clears — real incidents aren't closed out the instant a number hits zero; they still need to be
 * stood down (matches the alert engine's own hysteresis philosophy, just a flat minimum here instead
 * of a clear-streak since incidents don't flap the way a threshold-crossing alert can). */
const MIN_OPEN_TICKS = 60;

/** Keeps every open incident's links and counts in lock step with the live village/road/camp/asset
 * state every tick — the same "rebuild fresh, never let a second copy drift" rule already used for
 * `recomputeCutoffVillages`. An incident auto-closes once its villages are no longer cut off, none of
 * its linked roads/bridges are still blocked or damaged, and everyone in its footprint has either been
 * rescued or evacuated. */
export function recomputeIncidents(state: SimulationState): void {
  for (const incident of state.incidents) {
    if (incident.status === 'closed') continue;
    const villageIds = incident.villages.map((v) => v.id);
    incident.villages = linkVillages(state, villageIds);
    incident.roads = linkRoads(state, incident.roads.map((r) => r.id));
    incident.counts = computeCounts(state, villageIds);
    incident.isolatedVillageCount = incident.villages.filter((v) => v.cutOff).length;
    incident.blockedLinkCount = incident.roads.filter((r) => r.status !== 'open').length;
    incident.camps = nearbyCamps(state, incident.location.pos);
    incident.resources = nearbyResources(state, incident.location.pos);

    const peopleAccountedFor = incident.counts.stranded === 0 && incident.counts.requiringMedical === 0;
    const resolved = incident.isolatedVillageCount === 0 && incident.blockedLinkCount === 0 && peopleAccountedFor;
    if (resolved && state.tick - incident.reportedAtTick >= MIN_OPEN_TICKS) {
      incident.status = 'closed';
      incident.closedAtTick = state.tick;
    }
  }
}
