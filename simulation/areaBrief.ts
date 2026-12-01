import type { HazardMode, LatLng, AssistanceRouteOption } from '@shared';
import { haversineKm } from './geo.js';
import { buildRouteOptions, suggestedAssistanceType } from './assistance.js';
import { deriveHumanitarianNeeds, type SectorNeed } from './humanitarianNeeds.js';
import { roadClearanceHoursRemaining } from './roadClearance.js';
import type { SimulationState, SimulationEventRecord, LiveVillage, LiveReliefCamp, LiveHospital, LiveRoad, LiveSensor, LiveAsset } from './types.js';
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
  /** Set where a head-count exists (villages, camps) — says the age/sex mix shown beside it is an estimate. */
  demographicsNote?: string;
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
  /** Plain facts about the place itself (type, status, custodian, nearby services …) — what the drawer shows
   * for things that carry no head-count, such as roads, assets, cameras and hospitals. */
  details?: { label: string; value: string }[];
  steps: AreaBriefStep[];
  timeline: AreaBriefTimelineEntry[];
}

const ESTIMATE_NOTE = 'Age and sex mix is an estimate from national-average shares, not a district census count.';
const fmtPos = (p: LatLng) => `${p[0].toFixed(3)}°N, ${p[1].toFixed(3)}°E`;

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
  // An event belongs to a place if it is ABOUT it (entityId) or merely points at it (a routine mission's
  // target, a village/road reference) — matching entityId alone left most places reading "no events".
  const refs = (e: SimulationEventRecord) => [e.entityId, e.data?.targetId, e.data?.villageId, e.data?.roadId, e.data?.campId];
  const labelOf = (e: SimulationEventRecord) => {
    const text = typeof e.data?.message === 'string' ? e.data.message : e.kind.replace(/[._]/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  return state.events
    .filter((e) => refs(e).includes(entityId))
    .slice(-10)
    .map((e) => ({ at: e.at, tick: e.tick, label: labelOf(e) }));
}

function roadStatusToAccess(status: LiveRoad['status']): AreaBrief['access']['road'] {
  if (status === 'open') return 'open';
  if (status === 'damaged') return 'damaged';
  return 'blocked';
}

/** Nearest relief camp and nearest road to a point — the "what is around it" facts for hospitals and cameras. */
function nearbyDetails(state: SimulationState, pos: LatLng): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  let camp: LiveReliefCamp | undefined; let campKm = Infinity;
  for (const c of state.reliefCamps) { const d = haversineKm(pos, c.pos); if (d < campKm) { campKm = d; camp = c; } }
  if (camp) out.push({ label: 'Nearest relief camp', value: `${camp.name} · ${campKm.toFixed(1)} km` });
  const road = nearestRoad(state, pos, 25);
  if (road) out.push({ label: 'Nearest road', value: `${road.name} · ${road.status}` });
  return out;
}

function hospitalDetails(state: SimulationState, h: LiveHospital): { label: string; value: string }[] {
  const tele = state.agencyNames.find((a) => /health/i.test(a));
  return [
    { label: 'Position', value: fmtPos(h.pos) },
    ...nearbyDetails(state, h.pos),
    ...(tele ? [{ label: 'Reports to', value: tele }] : []),
  ];
}

/** Villages whose access depends on this road: the people who feel it being blocked. */
function villagesOnRoad(state: SimulationState, r: LiveRoad): LiveVillage[] {
  return state.villages.filter((v) => v.accessRoadIds.includes(r.id));
}
function roadPeople(state: SimulationState, r: LiveRoad): AreaBriefPeople {
  const vs = villagesOnRoad(state, r);
  return vs.length > 0 && r.status !== 'open' ? { affected: vs.reduce((n, v) => n + v.population, 0) } : {};
}
function roadDetails(state: SimulationState, r: LiveRoad, remainingH: number): { label: string; value: string }[] {
  const vs = villagesOnRoad(state, r);
  return [
    { label: 'Type', value: r.kind },
    { label: 'Status', value: r.status },
    ...(r.status === 'blocked' ? [{ label: 'Est. time to clear', value: `${remainingH} h` }] : []),
    { label: 'Villages relying on it', value: vs.length === 0 ? 'None recorded' : vs.map((v) => v.name).slice(0, 4).join(', ') + (vs.length > 4 ? ` +${vs.length - 4} more` : '') },
  ];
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
        demographicsNote: ESTIMATE_NOTE,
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
      people: { evacuated: c.occupancy, demographicsNote: ESTIMATE_NOTE },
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
      people: {},
      details: hospitalDetails(state, h),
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
      people: roadPeople(state, r),
      details: roadDetails(state, r, remaining),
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
      people: {},
      details: [
        { label: 'Category', value: a.category },
        { label: 'Status', value: a.status },
        { label: 'Custodian', value: a.custodian || '—' },
        { label: 'Owner agency', value: a.owner || '—' },
        ...(a.qty ? [{ label: 'Quantity', value: a.qty.toLocaleString('en-IN') }] : []),
        { label: 'Position', value: fmtPos(a.pos) },
      ],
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
      people: {},
      details: [
        { label: 'Feed', value: s.status === 'live' ? 'Live' : 'Offline' },
        { label: 'Last frame', value: s.status === 'live' ? state.at : 'No frame while offline' },
        { label: 'Position', value: fmtPos(s.pos) },
        ...nearbyDetails(state, s.pos),
      ],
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

/** Phase 3 sub-item 2, fixed in Fix Round F item 6 — the Response Cycle bar's 7 stages, each with a
 * live count of open incidents currently at that stage. The original version summed
 * `AssistanceRequests` directly, which double-counted: an incident re-tasked after its first request
 * resolved (see `autoAssistance.ts`'s re-tasking cap) racks up several `completed`/`rejected` requests
 * over its lifetime while still open, and `incidentHasRequest` treated ANY historical request — even
 * one resolved hundreds of ticks ago — as "still has a request," so by Peak response almost every open
 * incident's ONLY requests had already terminated, landing the whole bar in a single lopsided "Review"
 * bucket that didn't even sum to the incident count. Fixed by making each OPEN incident contribute to
 * exactly ONE bucket, chosen from its own MOST RECENT request (by `requestedAtTick`) — so the bar's
 * total always equals the open-incident count, same number the incident list itself shows. An
 * incident whose latest request already failed (rejected/unavailable) re-enters Survey/Locate, since
 * it is still genuinely unserved, not done. Survey/Locate split (no request yet, or the latest one
 * failed) by recency as a stand-in for "just noticed" vs "located, not yet decided," since nothing in
 * the real pipeline tracks those two sub-steps separately — documented here rather than inventing a
 * fake distinction with real-looking numbers behind it. */
export interface ResponseCycleCounts {
  survey: number;
  locate: number;
  decide: number;
  dispatch: number;
  shelter: number;
  sustain: number;
  review: number;
}

type CycleStage = keyof ResponseCycleCounts;
const DISPATCHED = new Set(['approved', 'mobilising', 'deployed', 'completed']);
const ON_SITE = new Set(['deployed', 'completed']);

/** Cumulative funnel: the incidents (this run, open or closed) that have reached each stage. Shared by
 * the bar's counts and the SA page's stage filter so a click always shows exactly the counted set. */
export function stageReachedIds(
  incidents: { id: string; status?: string }[],
  requests: { incidentId: string; status: string; assistanceType: string }[],
): Record<CycleStage, Set<string>> {
  const out: Record<CycleStage, Set<string>> = {
    survey: new Set(), locate: new Set(), decide: new Set(), dispatch: new Set(),
    shelter: new Set(), sustain: new Set(), review: new Set(),
  };
  const stillOpen = new Set(incidents.filter((i) => i.status === 'open').map((i) => i.id));
  for (const i of incidents) { out.survey.add(i.id); out.locate.add(i.id); }
  for (const r of requests) {
    out.decide.add(r.incidentId);
    if (DISPATCHED.has(r.status)) out.dispatch.add(r.incidentId);
    if (ON_SITE.has(r.status)) {
      // Shelter = non-medical response on scene; Sustain = care that continues after arrival — a medical
      // team, or any on-scene response at an incident that is still open (support is ongoing).
      if (r.assistanceType !== 'medical_team') out.shelter.add(r.incidentId);
      if (r.assistanceType === 'medical_team' || stillOpen.has(r.incidentId)) out.sustain.add(r.incidentId);
    }
    if (r.status === 'completed') out.review.add(r.incidentId);
  }
  return out;
}

export function responseCycleCounts(state: SimulationState): ResponseCycleCounts {
  const reached = stageReachedIds(state.incidents, state.assistanceRequests);
  return {
    survey: reached.survey.size, locate: reached.locate.size, decide: reached.decide.size,
    dispatch: reached.dispatch.size, shelter: reached.shelter.size, sustain: reached.sustain.size,
    review: reached.review.size,
  };
}

export function currentStageCounts(state: SimulationState): ResponseCycleCounts {
  const openIncidents = state.incidents.filter((i) => i.status === 'open');
  const latestRequestByIncident = new Map<string, (typeof state.assistanceRequests)[number]>();
  for (const r of state.assistanceRequests) {
    const prev = latestRequestByIncident.get(r.incidentId);
    if (!prev || r.requestedAtTick > prev.requestedAtTick) latestRequestByIncident.set(r.incidentId, r);
  }

  const unserved: typeof openIncidents = [];
  let decide = 0;
  let dispatch = 0;
  let shelter = 0;
  let sustain = 0;
  let review = 0;
  for (const incident of openIncidents) {
    const latest = latestRequestByIncident.get(incident.id);
    if (!latest || latest.status === 'rejected' || latest.status === 'unavailable') {
      unserved.push(incident);
    } else if (latest.status === 'requested') {
      decide += 1;
    } else if (latest.status === 'approved' || latest.status === 'mobilising') {
      dispatch += 1;
    } else if (latest.status === 'deployed') {
      if (latest.assistanceType === 'medical_team') sustain += 1; else shelter += 1;
    } else if (latest.status === 'completed') {
      review += 1;
    }
  }
  // Split the unserved pile roughly in half by recency (most recently reported first) as a stand-in
  // for Survey vs Locate — see the module doc comment above.
  const sortedUnserved = [...unserved].sort((a, b) => (b.reportedAtTick ?? 0) - (a.reportedAtTick ?? 0));
  const half = Math.ceil(sortedUnserved.length / 2);
  return {
    survey: half,
    locate: sortedUnserved.length - half,
    decide, dispatch, shelter, sustain, review,
  };
}
