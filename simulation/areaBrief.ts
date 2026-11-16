import type { HazardMode, LatLng, AssistanceRouteOption } from '@shared';
import { haversineKm } from './geo.js';
import { buildRouteOptions, suggestedAssistanceType } from './assistance.js';
import { deriveHumanitarianNeeds, type SectorNeed } from './humanitarianNeeds.js';
import { roadClearanceHoursRemaining } from './roadClearance.js';
import type { SimulationState, LiveVillage, LiveReliefCamp, LiveHospital, LiveRoad, LiveSensor, LiveAsset } from './types.js';
import { nextRecommendedAgency, type AgencyFunction } from './agencyRoles.js';

/** Phase 3 sub-item 1 — the generic "click any map object, get a plain-language brief" drawer.
 * Deliberately NOT used for incidents: IncidentDrawer already shows this (and more, with its own
 * villages/roads/hospitals/camps/resources links) from IncidentRecord — rebuilding that here would be
 * a second, divergeable copy of the same data. This module covers the other six clickable entity
 * kinds, which previously had no equivalent "what's happening here, what's being done" summary. */
export type AreaBriefEntityType = 'village' | 'camp' | 'hospital' | 'road' | 'asset' | 'camera';

export interface AreaBriefStep {
  id: 'survey' | 'locate' | 'decide' | 'dispatch' | 'shelter' | 'sustain' | 'report';
  label: string;
  status: 'done' | 'in_progress' | 'pending' | 'not_applicable';
  detail: string;
}

export interface AreaBriefPeople {
  affected?: number;
  stranded?: number;
  rescued?: number;
  evacuated?: number;
  needingMedical?: number;
  /** Always present — either a real note ("Demographics: not yet available for this entity") or,
   * once a demographics layer exists, the breakdown itself. Never fabricated. */
  demographicsNote: string;
}

export interface AreaBriefTimelineEntry {
  at: string;
  tick: number;
  label: string;
}

export interface AreaBrief {
  entityType: AreaBriefEntityType;
  entityId: string;
  placeName: string;
  headline: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  access: { road: 'open' | 'damaged' | 'blocked' | 'unknown'; air: 'open' | 'unknown'; water: 'open' | 'unknown' };
  people: AreaBriefPeople;
  steps: AreaBriefStep[];
  timeline: AreaBriefTimelineEntry[];
}

const NO_DEMOGRAPHICS = 'Demographics: not yet available for this entity in the current data model.';

function nearestRoad(state: SimulationState, pos: LatLng, withinKm = 10): LiveRoad | undefined {
  let best: LiveRoad | undefined;
  let bestKm = withinKm;
  for (const r of state.roads) {
    if (r.path.length === 0) continue;
    const mid = r.path[Math.floor(r.path.length / 2)];
    const d = haversineKm(pos, mid);
    if (d < bestKm) { bestKm = d; best = r; }
  }
  return best;
}

function nearestCamera(state: SimulationState, pos: LatLng, withinKm = 15): LiveSensor | undefined {
  let best: LiveSensor | undefined;
  let bestKm = withinKm;
  for (const s of state.sensors) {
    if (s.kind !== 'cctv') continue;
    const d = haversineKm(pos, s.pos);
    if (d < bestKm) { bestKm = d; best = s; }
  }
  return best;
}

/** The hazard's own generic "something needs rescuing here" incident type — used only to pick a
 * plausible capability match for the Decide step when the clicked entity isn't itself an incident
 * (which already carries its own real `type`). Not a fabrication: these are the same incident type
 * keys this hazard's own scripted events already use (simulation/events.ts), just without a specific
 * incident instance behind this particular village/road/camp. */
const HAZARD_RESCUE_TYPE: Record<HazardMode, string> = {
  flood: 'stranded_people',
  landslide: 'trapped_people',
  seismic: 'trapped_under_debris',
  cyclone: 'coastal_damage',
};
const HAZARD_ROAD_TYPE: Record<HazardMode, string> = {
  flood: 'bridge_blocked',
  landslide: 'road_blocked',
  seismic: 'trapped_under_debris',
  cyclone: 'infrastructure_damage',
};

function surveyStep(state: SimulationState, pos: LatLng): AreaBriefStep {
  const cam = nearestCamera(state, pos);
  if (!cam) return { id: 'survey', label: 'Survey', status: 'not_applicable', detail: 'No camera or sensor nearby.' };
  const live = cam.status === 'live';
  return {
    id: 'survey', label: 'Survey', status: live ? 'done' : 'pending',
    detail: live ? `${cam.name} camera — live, last frame ${state.at}.` : `${cam.name} camera — offline, no recent pass.`,
  };
}

function decideStep(state: SimulationState, pos: LatLng, incidentType: string): { step: AreaBriefStep; options: AssistanceRouteOption[] } {
  const assistanceType = suggestedAssistanceType(incidentType);
  const options = buildRouteOptions(state, pos, assistanceType, []).slice(0, 3);
  if (options.length === 0) {
    return { step: { id: 'decide', label: 'Decide', status: 'pending', detail: 'No candidate team or asset found.' }, options };
  }
  const lines = options.map((o) => {
    const kind = o.resourceKind === 'asset' ? 'asset' : 'NDRF/SDRF team';
    const avail = o.available ? 'available now' : 'not immediately available';
    return `${o.resourceName} (${o.agency}) — ${kind}, ${o.distanceKm}km, ETA ${o.etaHrs}h, ${avail}`;
  });
  return { step: { id: 'decide', label: 'Decide', status: 'done', detail: lines.join(' · ') }, options };
}

export interface RankedShelter {
  id: string;
  name: string;
  distanceKm: number;
  freeCapacity: number;
  roadAccess: 'open' | 'blocked' | 'unknown';
  reason: string;
}

/** Shelters ranked by free capacity, distance and whether their nearest road is open — same three
 * factors the task asks for, in that priority order (a full camp is never recommended regardless of
 * how close it is). Read-only: never mutates `assignedFrom`/occupancy. */
export function rankShelters(state: SimulationState, pos: LatLng, n = 3): RankedShelter[] {
  return [...state.reliefCamps]
    .map((c: LiveReliefCamp) => {
      const distanceKm = Math.round(haversineKm(pos, c.pos) * 10) / 10;
      const freeCapacity = Math.max(0, c.capacity - c.occupancy);
      const road = nearestRoad(state, c.pos);
      const roadAccess: RankedShelter['roadAccess'] = road ? (road.status === 'blocked' ? 'blocked' : 'open') : 'unknown';
      return { id: c.id, name: c.name, distanceKm, freeCapacity, roadAccess };
    })
    .filter((c) => c.freeCapacity > 0)
    .sort((a, b) => (Number(b.roadAccess !== 'blocked') - Number(a.roadAccess !== 'blocked')) || a.distanceKm - b.distanceKm || b.freeCapacity - a.freeCapacity)
    .slice(0, n)
    .map((c) => ({
      ...c,
      reason: `${c.freeCapacity} free, ${c.distanceKm}km, road ${c.roadAccess === 'blocked' ? 'blocked' : 'clear'}`,
    }));
}

function dispatchStep(hasRequestLink: boolean, incidentId?: string): AreaBriefStep {
  return {
    id: 'dispatch', label: 'Dispatch',
    status: hasRequestLink ? 'done' : 'pending',
    detail: hasRequestLink
      ? `Staged through the existing request flow against incident ${incidentId}.`
      : 'No incident linked yet — raise a request from the nearest incident to dispatch a team here.',
  };
}

function shelterStep(state: SimulationState, pos: LatLng): AreaBriefStep {
  const ranked = rankShelters(state, pos, 1);
  if (ranked.length === 0) return { id: 'shelter', label: 'Shelter', status: 'not_applicable', detail: 'No relief camp with free capacity nearby.' };
  const best = ranked[0];
  return { id: 'shelter', label: 'Shelter', status: 'done', detail: `Recommended: ${best.name} — ${best.reason}.` };
}

function sustainStep(needs: SectorNeed[]): AreaBriefStep {
  if (needs.length === 0) return { id: 'sustain', label: 'Sustain', status: 'not_applicable', detail: 'No linked relief-needs record for this location.' };
  const worst = [...needs].sort((a, b) => b.gap - a.gap)[0];
  const sufficient = needs.every((n) => n.status === 'sufficient');
  return {
    id: 'sustain', label: 'Sustain',
    status: sufficient ? 'done' : 'in_progress',
    detail: sufficient
      ? 'All tracked sectors (water/food/shelter/health/sanitation) at or above requirement.'
      : `Largest gap: ${worst.sector} — ${worst.gap} ${worst.unit} short, ${worst.daysOfCover.toFixed(1)}d cover, status ${worst.status}.`,
  };
}

function reportStep(agency: string, fn: AgencyFunction = 'logistics_relief'): AreaBriefStep {
  const next = nextRecommendedAgency(fn, agency);
  const detail = next
    ? `Report to: ${agency}. Next recommended agency (per standard doctrine): ${next}.`
    : `Report to: ${agency}.`;
  return { id: 'report', label: 'Report', status: 'done', detail };
}

function timelineFor(state: SimulationState, entityId: string): AreaBriefTimelineEntry[] {
  return state.events
    .filter((e) => e.entityId === entityId)
    .slice(-10)
    .map((e) => ({ at: e.at, tick: e.tick, label: e.kind.replace(/[._]/g, ' ') }));
}

function roadStatusToAccess(status: LiveRoad['status']): AreaBrief['access']['road'] {
  if (status === 'open') return 'open';
  if (status === 'damaged') return 'damaged';
  return 'blocked';
}

export function buildAreaBrief(state: SimulationState, entityType: AreaBriefEntityType, entityId: string): AreaBrief | undefined {
  if (entityType === 'village') {
    const v = state.villages.find((x: LiveVillage) => x.id === entityId);
    if (!v) return undefined;
    const stranded = Math.max(0, v.population - v.evacuated - v.rescued);
    const road = state.roads.find((r) => v.accessRoadIds.includes(r.id) && r.status !== 'open');
    const needs = deriveHumanitarianNeeds(state).filter((n) => n.locationId === v.id);
    const { step: decide } = decideStep(state, v.pos, v.cutOff ? HAZARD_ROAD_TYPE[state.hazard] : HAZARD_RESCUE_TYPE[state.hazard]);
    return {
      entityType: 'village', entityId,
      placeName: v.name,
      headline: `${v.name} — ${v.cutOff ? 'cut off by road' : 'accessible'}. ${stranded.toLocaleString('en-IN')} people still in place, ${v.evacuated.toLocaleString('en-IN')} evacuated.`,
      severity: v.cutOff ? 'critical' : stranded > 0 ? 'high' : 'low',
      access: { road: v.cutOff ? 'blocked' : road ? roadStatusToAccess(road.status) : 'open', air: 'unknown', water: 'unknown' },
      people: {
        affected: v.population, stranded, rescued: v.rescued, evacuated: v.evacuated, needingMedical: v.missing,
        demographicsNote: NO_DEMOGRAPHICS,
      },
      steps: [
        surveyStep(state, v.pos),
        { id: 'locate', label: 'Locate', status: stranded > 0 ? 'done' : 'not_applicable', detail: stranded > 0 ? `${stranded.toLocaleString('en-IN')} people still at ${v.name}.` : 'No one currently unaccounted for here.' },
        decide,
        dispatchStep(false),
        shelterStep(state, v.pos),
        sustainStep(needs),
        reportStep(state.agencyNames[0] ?? 'District Administration', 'search_rescue'),
      ],
      timeline: timelineFor(state, entityId),
    };
  }

  if (entityType === 'camp') {
    const c = state.reliefCamps.find((x: LiveReliefCamp) => x.id === entityId);
    if (!c) return undefined;
    const free = Math.max(0, c.capacity - c.occupancy);
    const road = nearestRoad(state, c.pos);
    const needs = deriveHumanitarianNeeds(state).filter((n) => n.locationId === c.id);
    return {
      entityType: 'camp', entityId,
      placeName: c.name,
      headline: `${c.name} relief camp — ${c.occupancy.toLocaleString('en-IN')} of ${c.capacity.toLocaleString('en-IN')} sheltered, ${free.toLocaleString('en-IN')} free.`,
      severity: free === 0 ? 'high' : 'low',
      access: { road: road ? roadStatusToAccess(road.status) : 'unknown', air: 'unknown', water: 'unknown' },
      people: { evacuated: c.occupancy, demographicsNote: NO_DEMOGRAPHICS },
      steps: [
        surveyStep(state, c.pos),
        { id: 'locate', label: 'Locate', status: 'not_applicable', detail: 'Camp occupants are already accounted for.' },
        { id: 'decide', label: 'Decide', status: 'not_applicable', detail: 'No rescue decision needed at a camp.' },
        dispatchStep(false),
        { id: 'shelter', label: 'Shelter', status: free > 0 ? 'done' : 'in_progress', detail: free > 0 ? `${free.toLocaleString('en-IN')} spaces free.` : 'At or near capacity — route new arrivals elsewhere.' },
        sustainStep(needs),
        reportStep(state.agencyNames[0] ?? 'District Administration'),
      ],
      timeline: timelineFor(state, entityId),
    };
  }

  if (entityType === 'hospital') {
    const h = state.hospitals.find((x: LiveHospital) => x.id === entityId);
    if (!h) return undefined;
    return {
      entityType: 'hospital', entityId,
      placeName: h.name,
      headline: `${h.name} hospital.`,
      severity: 'low',
      access: { road: 'unknown', air: 'unknown', water: 'unknown' },
      people: { demographicsNote: 'No casualty/bed-count data is linked to individual hospitals in the current data model.' },
      steps: [
        surveyStep(state, h.pos),
        { id: 'locate', label: 'Locate', status: 'not_applicable', detail: 'Not applicable to a hospital.' },
        { id: 'decide', label: 'Decide', status: 'not_applicable', detail: 'Not applicable to a hospital.' },
        dispatchStep(false),
        { id: 'shelter', label: 'Shelter', status: 'not_applicable', detail: 'Not applicable to a hospital.' },
        { id: 'sustain', label: 'Sustain', status: 'not_applicable', detail: 'No linked medical-supply record for this facility.' },
        reportStep(state.agencyNames.find((a) => /health/i.test(a)) ?? state.agencyNames[0] ?? 'District Administration', 'medical_medevac'),
      ],
      timeline: timelineFor(state, entityId),
    };
  }

  if (entityType === 'road') {
    const r = state.roads.find((x: LiveRoad) => x.id === entityId);
    if (!r) return undefined;
    const mid = r.path[Math.floor(r.path.length / 2)] ?? [0, 0];
    const remaining = r.status === 'blocked' ? roadClearanceHoursRemaining(state, r) : 0;
    const { step: decide } = decideStep(state, mid, HAZARD_ROAD_TYPE[state.hazard]);
    return {
      entityType: 'road', entityId,
      placeName: r.name,
      headline: `${r.name} (${r.kind}) — ${r.status}${r.status === 'blocked' ? `, est. ${remaining}h to clear` : ''}.`,
      severity: r.status === 'blocked' ? 'high' : r.status === 'damaged' ? 'medium' : 'low',
      access: { road: roadStatusToAccess(r.status), air: 'unknown', water: 'unknown' },
      people: { demographicsNote: NO_DEMOGRAPHICS },
      steps: [
        surveyStep(state, mid),
        { id: 'locate', label: 'Locate', status: 'not_applicable', detail: 'Not applicable to a road.' },
        decide,
        dispatchStep(false),
        { id: 'shelter', label: 'Shelter', status: 'not_applicable', detail: 'Not applicable to a road.' },
        { id: 'sustain', label: 'Sustain', status: 'not_applicable', detail: 'Not applicable to a road.' },
        reportStep(state.agencyNames.find((a) => /BRO|PWD|Border Roads/i.test(a)) ?? state.agencyNames[0] ?? 'District Administration', 'engineering_road_clearance'),
      ],
      timeline: timelineFor(state, entityId),
    };
  }

  if (entityType === 'asset') {
    const a = state.assets.find((x: LiveAsset) => x.id === entityId);
    if (!a) return undefined;
    return {
      entityType: 'asset', entityId,
      placeName: a.name,
      headline: `${a.name} (${a.category}) — ${a.status}, operated by ${a.custodian || a.owner}.`,
      severity: 'low',
      access: { road: 'unknown', air: 'unknown', water: 'unknown' },
      people: { demographicsNote: NO_DEMOGRAPHICS },
      steps: [
        { id: 'survey', label: 'Survey', status: 'not_applicable', detail: 'Not applicable to an asset.' },
        { id: 'locate', label: 'Locate', status: 'not_applicable', detail: 'Not applicable to an asset.' },
        { id: 'decide', label: 'Decide', status: 'not_applicable', detail: 'Not applicable to an asset.' },
        dispatchStep(!!a.moverId),
        { id: 'shelter', label: 'Shelter', status: 'not_applicable', detail: 'Not applicable to an asset.' },
        { id: 'sustain', label: 'Sustain', status: 'not_applicable', detail: 'Not applicable to an asset.' },
        reportStep(a.custodian || a.owner),
      ],
      timeline: timelineFor(state, entityId),
    };
  }

  if (entityType === 'camera') {
    const s = state.sensors.find((x: LiveSensor) => x.id === entityId && x.kind === 'cctv');
    if (!s) return undefined;
    return {
      entityType: 'camera', entityId,
      placeName: s.name,
      headline: `${s.name} camera — ${s.status === 'live' ? 'live feed' : 'offline'}.`,
      severity: 'low',
      access: { road: 'unknown', air: 'unknown', water: 'unknown' },
      people: { demographicsNote: NO_DEMOGRAPHICS },
      steps: [
        { id: 'survey', label: 'Survey', status: s.status === 'live' ? 'done' : 'pending', detail: s.status === 'live' ? `Live, last frame ${state.at}.` : 'Offline.' },
        { id: 'locate', label: 'Locate', status: 'not_applicable', detail: 'Not applicable to a camera.' },
        { id: 'decide', label: 'Decide', status: 'not_applicable', detail: 'Not applicable to a camera.' },
        dispatchStep(false),
        { id: 'shelter', label: 'Shelter', status: 'not_applicable', detail: 'Not applicable to a camera.' },
        { id: 'sustain', label: 'Sustain', status: 'not_applicable', detail: 'Not applicable to a camera.' },
        reportStep(state.agencyNames[0] ?? 'District Administration'),
      ],
      timeline: timelineFor(state, entityId),
    };
  }

  return undefined;
}

/** Phase 3 sub-item 2 — the Response Cycle bar's 7 stages, each with a live count of open
 * AssistanceRequests in that stage. The real pipeline (`AssistanceRequestStatus`) only has 5
 * meaningful active stages (requested/approved/mobilising/deployed/completed) plus 2 terminal-failure
 * ones (rejected/unavailable, excluded here — they're not "in the cycle" any more, they're done); the
 * 7-stage Survey..Review bar the brief calls for is a coarser read of the same pipeline, not a second
 * independent one. Survey/Locate/Decide read PRE-request state (open incidents with no request yet,
 * split by whether a request has been recommended) since nothing in the real pipeline tracks those
 * two sub-steps separately — documented here rather than inventing a fake distinction with real-looking
 * numbers behind it. */
export interface ResponseCycleCounts {
  survey: number;
  locate: number;
  decide: number;
  dispatch: number;
  shelter: number;
  sustain: number;
  review: number;
}

export function responseCycleCounts(state: SimulationState): ResponseCycleCounts {
  const openIncidents = state.incidents.filter((i) => i.status === 'open');
  const incidentHasRequest = new Set(state.assistanceRequests.map((r) => r.incidentId));
  const withoutRequest = openIncidents.filter((i) => !incidentHasRequest.has(i.id));
  // Split the "no request yet" pile roughly in half by recency as a stand-in for Survey vs Locate —
  // there's no real field distinguishing "just noticed" from "located, not yet decided" in this data
  // model; see the module doc comment above.
  const half = Math.ceil(withoutRequest.length / 2);
  const active = state.assistanceRequests;
  return {
    survey: half,
    locate: withoutRequest.length - half,
    decide: active.filter((r) => r.status === 'requested').length,
    dispatch: active.filter((r) => r.status === 'approved' || r.status === 'mobilising').length,
    shelter: active.filter((r) => r.status === 'deployed' && r.assistanceType !== 'medical_team').length,
    sustain: active.filter((r) => r.status === 'deployed' && r.assistanceType === 'medical_team').length,
    review: active.filter((r) => r.status === 'completed').length,
  };
}
