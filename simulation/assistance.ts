import type {
  HazardMode, AssistanceRequest, AssistanceRequestStatus, AssistanceRouteOption, AlertSeverityValue,
} from '@shared';
import { createRng } from './rng.js';
import { haversineKm, interpolatePath } from './geo.js';
import { setRoadStatus } from './events.js';
import { PHASE_TICKS } from './realism.js';
import type { SimulationState, LiveVillage, LiveMover, LiveTask } from './types.js';

const HAZARD_CODE: Record<HazardMode, string> = { cyclone: 'CYC', flood: 'FLD', landslide: 'LND', seismic: 'SEI' };
// Same compressed scale `rules.ts`'s inter-agency requests use (duplicated rather than imported, to
// avoid assistance.ts <-> rules.ts becoming a circular import — rules.ts is the one that calls into
// this file, never the other way round).
const TICKS_PER_SIMULATED_HOUR = 400 / 72;
const REQUEST_SLA_HOURS = 6;
/** A scripted scenario chance, not a real capacity model — some requests come back Rejected or
 * Unavailable so the "suggest the next alternative" path is genuinely exercised, not just theoretical. */
const REJECTION_CHANCE = 0.15;
const MISSION_FAIL_CHANCE = 0.08;
/** How many people one mission can handle — a modest, simulated capacity, the same across types so no
 * single assistance type looks artificially more effective than another. */
const MISSION_CAPACITY = 40;

export const ASSISTANCE_ALLOWED_TRANSITIONS: Record<AssistanceRequestStatus, AssistanceRequestStatus[]> = {
  requested: ['approved', 'rejected', 'unavailable'],
  approved: ['mobilising'],
  mobilising: ['deployed'],
  deployed: ['completed'],
  completed: [],
  rejected: [],
  unavailable: [],
};

type AssistanceEffect = 'rescue' | 'evacuate' | 'medical' | 'clear_road';

interface AssistanceTypeTemplate {
  type: string;
  label: string;
  effect: AssistanceEffect;
  /** Which incident types this is a sensible default for — used only to suggest the form's
   * default selection; the requester may still pick any type. */
  forIncidentTypes: string[];
  categoryMatch: RegExp;
}

/** The scenario's own catalogue of assistance types — configurable per hazard, not a hardcoded
 * recommendation. Every type can draw on either a matching asset or an NDRF/SDRF team, so the route
 * comparison is never empty even in a scenario fixture with few matching asset categories. */
export const ASSISTANCE_TYPES: Record<string, AssistanceTypeTemplate> = {
  boat_rescue: {
    type: 'boat_rescue', label: 'Boat rescue', effect: 'rescue',
    forIncidentTypes: ['stranded_people', 'inaccessible_village', 'bridge_blocked'],
    categoryMatch: /boat|cutter|craft|vessel/i,
  },
  helicopter_evacuation: {
    type: 'helicopter_evacuation', label: 'Helicopter evacuation', effect: 'evacuate',
    forIncidentTypes: ['stranded_people', 'inaccessible_village', 'settlement_isolated', 'coastal_damage'],
    categoryMatch: /helicopter|air/i,
  },
  specialist_rescue: {
    type: 'specialist_rescue', label: 'Specialist rescue team', effect: 'rescue',
    forIncidentTypes: ['structure_collapse', 'trapped_under_debris', 'trapped_people'],
    categoryMatch: /rescue|specialist|search|dog/i,
  },
  medical_team: {
    type: 'medical_team', label: 'Medical team', effect: 'medical',
    forIncidentTypes: ['structure_collapse', 'trapped_under_debris', 'trapped_people', 'maritime_rescue_needed'],
    categoryMatch: /medical|ambulance|health/i,
  },
  engineering_clearance: {
    type: 'engineering_clearance', label: 'Engineering / road clearance', effect: 'clear_road',
    forIncidentTypes: ['bridge_blocked', 'road_blocked', 'infrastructure_damage'],
    categoryMatch: /engineer|excavator|bulldozer|jcb|crane/i,
  },
  maritime_rescue: {
    type: 'maritime_rescue', label: 'Maritime rescue', effect: 'rescue',
    forIncidentTypes: ['maritime_rescue_needed', 'coastal_damage'],
    categoryMatch: /boat|ship|vessel|cutter|navy/i,
  },
};

/** The assistance type this incident's own type most plausibly needs — the form's pre-filled default,
 * never the only option a requester can pick. */
export function suggestedAssistanceType(incidentType: string): string {
  const match = Object.values(ASSISTANCE_TYPES).find((t) => t.forIncidentTypes.includes(incidentType));
  return match?.type ?? 'specialist_rescue';
}

/** Asset categories that can carry a response out (boats, aircraft, ground transport, heavy equipment,
 * rescue equipment, specialist teams) — relief supplies, comms and power are not substitutes. */
const SUBSTITUTE_CATEGORY = /boat|craft|helicopter|air|vehicle|truck|transport|heavy equipment|specialist|^equipment$/i;

function speedKmH(resourceKind: 'asset' | 'ndrf_team', category?: string): number {
  if (category && /helicopter|air/i.test(category)) return 150;
  if (category && /boat|cutter|craft|vessel/i.test(category)) return 22;
  if (resourceKind === 'ndrf_team') return 28;
  return 32;
}

/** The request's own route comparison — real candidate assets/NDRF teams, by real distance from the
 * incident, each with a mobilisation + travel estimate and whether it is actually available right now.
 * Excludes any resource id already offered to an earlier attempt for the same incident (see
 * `requestNextAlternative`), so a rejected/unavailable resource is never suggested twice. Exported for
 * reuse by areaBrief.ts's read-only "Decide" step preview — same ranking, no state mutation either way. */
export function buildRouteOptions(
  state: SimulationState, originPos: [number, number], assistanceType: string, excludeIds: string[],
): AssistanceRouteOption[] {
  const tmpl = ASSISTANCE_TYPES[assistanceType];
  const matchingAssets = state.assets.filter((a) => tmpl.categoryMatch.test(a.category));
  // At Peak response most matching resources are already out on tasks. When none of them is idle, offer
  // idle rescue-capable assets of other kinds as substitutes (an idle vehicle or helicopter for a boat
  // request) — a real control room re-tasks what it has rather than leaving the incident unserved.
  // Never a busy resource: one asset, one mission at a time.
  const noneIdle = !matchingAssets.some((a) => a.status === 'Available');
  const substitutes = noneIdle
    ? state.assets.filter((a) => a.status === 'Available' && !tmpl.categoryMatch.test(a.category) && SUBSTITUTE_CATEGORY.test(a.category))
    : [];
  const candidates = matchingAssets.length > 0 || substitutes.length > 0 ? [...matchingAssets, ...substitutes] : state.assets;
  const assetPool = candidates.filter((a) => !excludeIds.includes(a.id));
  const teamPool = state.ndrfTeams.filter((t) => t.status !== 'Completed' && !excludeIds.includes(t.id));

  const assetOptions: AssistanceRouteOption[] = assetPool.map((a) => {
    const distanceKm = Math.round(haversineKm(originPos, a.pos) * 10) / 10;
    const speed = speedKmH('asset', a.category);
    const travelHrs = Math.round((distanceKm / speed) * 10) / 10;
    const available = a.status === 'Available';
    const mobilisationHrs = available ? 1 : 3;
    return {
      resourceId: a.id, resourceName: a.name, resourceKind: 'asset' as const, agency: a.custodian || a.owner,
      distanceKm, mobilisationHrs, travelHrs, etaHrs: Math.round((mobilisationHrs + travelHrs) * 10) / 10, available,
    };
  });
  const teamOptions: AssistanceRouteOption[] = teamPool.map((t) => {
    const distanceKm = Math.round(haversineKm(originPos, t.pos) * 10) / 10;
    const speed = speedKmH('ndrf_team');
    const travelHrs = Math.round((distanceKm / speed) * 10) / 10;
    const available = t.status === 'Assigned';
    const mobilisationHrs = available ? 2 : 4;
    return {
      resourceId: t.id, resourceName: t.battalion, resourceKind: 'ndrf_team' as const, agency: t.battalion,
      distanceKm, mobilisationHrs, travelHrs, etaHrs: Math.round((mobilisationHrs + travelHrs) * 10) / 10, available,
    };
  });
  return [...assetOptions, ...teamOptions]
    .sort((a, b) => Number(b.available) - Number(a.available) || a.etaHrs - b.etaHrs)
    .slice(0, 4);
}

function pushHistory(state: SimulationState, req: AssistanceRequest, status: AssistanceRequestStatus, note?: string) {
  req.status = status;
  req.history.push({ at: state.at, tick: state.tick, status, note });
}

/** Asserts the transition against `ASSISTANCE_ALLOWED_TRANSITIONS` before applying it — the single
 * place `req.status` is ever written, so an invalid jump (e.g. 'requested' straight to 'deployed') is
 * structurally impossible from here on. */
function transitionTo(
  state: SimulationState, req: AssistanceRequest, next: AssistanceRequestStatus,
  recordEvent: (e: { kind: string; entityType: string; entityId?: string; data: Record<string, unknown> }) => void,
  note?: string,
): void {
  if (!ASSISTANCE_ALLOWED_TRANSITIONS[req.status].includes(next)) return;
  pushHistory(state, req, next, note);
  recordEvent({ kind: 'assistance.updated', entityType: 'AssistanceRequest', entityId: req.id, data: { status: next } });
}

type RecordEventFn = (e: { kind: string; entityType: string; entityId?: string; data: Record<string, unknown> }) => void;

function buildRequest(
  state: SimulationState, incidentId: string, assistanceType: string, reason: string, priority: AlertSeverityValue,
  requestingAgency: string, requestedByRole: string, routeOptions: AssistanceRouteOption[], supersedesRequestId: string | undefined,
): AssistanceRequest {
  state.assistanceRequestSeq += 1;
  return {
    id: `REQ-${HAZARD_CODE[state.hazard]}-${String(state.assistanceRequestSeq).padStart(4, '0')}`,
    incidentId, hazard: state.hazard, assistanceType, assistanceTypeLabel: ASSISTANCE_TYPES[assistanceType].label,
    reason, priority, requestingAgency, requestedByRole, status: 'requested', routeOptions,
    supersedesRequestId, slaHours: REQUEST_SLA_HOURS, slaTicks: Math.round(REQUEST_SLA_HOURS * TICKS_PER_SIMULATED_HOUR),
    requestedAtTick: state.tick, requestedAt: state.at, history: [{ at: state.at, tick: state.tick, status: 'requested' }],
  };
}

/** Raises a new assistance request against an incident — "nothing is re-entered": the caller passes
 * only what the form actually lets the requester change (type/reason/priority/agency); the route
 * comparison is always built fresh from the real, current state. */
export function createAssistanceRequest(
  state: SimulationState, incidentId: string, assistanceType: string, reason: string, priority: AlertSeverityValue,
  requestingAgency: string, requestedByRole: string, recordEvent: RecordEventFn,
): AssistanceRequest | undefined {
  const incident = state.incidents.find((i) => i.id === incidentId);
  if (!incident || !ASSISTANCE_TYPES[assistanceType]) return undefined;
  const routeOptions = buildRouteOptions(state, incident.location.pos, assistanceType, []);
  const req = buildRequest(state, incidentId, assistanceType, reason, priority, requestingAgency, requestedByRole, routeOptions, undefined);
  state.assistanceRequests.push(req);
  recordEvent({ kind: 'assistance.requested', entityType: 'AssistanceRequest', entityId: req.id, data: { incidentId, assistanceType } });
  return req;
}

/** After a Rejected/Unavailable outcome: a fresh request for the same incident/type/reason, with a
 * route comparison that excludes every resource offered to this chain so far — never the same resource
 * suggested twice, and never a retry of the SAME request object (the full attempt history stays on the
 * original, rejected one). */
export function requestNextAlternative(state: SimulationState, previousRequestId: string, recordEvent: RecordEventFn): AssistanceRequest | undefined {
  const prev = state.assistanceRequests.find((r) => r.id === previousRequestId);
  if (!prev || (prev.status !== 'rejected' && prev.status !== 'unavailable')) return undefined;
  const incident = state.incidents.find((i) => i.id === prev.incidentId);
  if (!incident) return undefined;

  const tried = new Set<string>();
  let cur: AssistanceRequest | undefined = prev;
  while (cur) {
    for (const o of cur.routeOptions) tried.add(o.resourceId);
    cur = cur.supersedesRequestId ? state.assistanceRequests.find((r) => r.id === cur!.supersedesRequestId) : undefined;
  }
  const routeOptions = buildRouteOptions(state, incident.location.pos, prev.assistanceType, [...tried]);
  if (routeOptions.length === 0) return undefined;
  const req = buildRequest(state, prev.incidentId, prev.assistanceType, prev.reason, prev.priority, prev.requestingAgency, prev.requestedByRole, routeOptions, prev.id);
  state.assistanceRequests.push(req);
  recordEvent({ kind: 'assistance.requested', entityType: 'AssistanceRequest', entityId: req.id, data: { incidentId: prev.incidentId, assistanceType: prev.assistanceType, supersedes: prev.id } });
  return req;
}

/** A commander/admin approves a pending request. If nothing in the comparison is currently available,
 * the request becomes Unavailable; otherwise a scripted scenario chance can still come back Rejected —
 * both terminal, both leaving `requestNextAlternative` as the real next step (never a silent retry). */
export function approveAssistanceRequest(state: SimulationState, requestId: string, approvedBy: string, recordEvent: RecordEventFn): AssistanceRequest | undefined {
  const req = state.assistanceRequests.find((r) => r.id === requestId);
  if (!req || req.status !== 'requested') return req;

  const available = req.routeOptions.filter((o) => o.available);
  if (available.length === 0) {
    transitionTo(state, req, 'unavailable', recordEvent, 'No resource in the comparison is currently available.');
    return req;
  }
  // Demo Mode suppresses the scripted rejection chance so a live walkthrough's normal approvals are
  // deterministic and repeatable — the Rejected/Unavailable path is still shown, but only when a
  // presenter deliberately triggers it via `forceAssistanceOutcome` ("Show rejected-request path").
  const rng = createRng(`${state.seed}:assist-approve:${requestId}`);
  if (!state.demoMode && rng() < REJECTION_CHANCE) {
    transitionTo(state, req, 'rejected', recordEvent, `Approved by ${approvedBy}, but the tasked agency could not confirm the response.`);
    return req;
  }

  const chosen = available[0];
  req.chosenOptionIndex = req.routeOptions.findIndex((o) => o.resourceId === chosen.resourceId);
  req.assignedResourceId = chosen.resourceId;
  req.assignedResourceKind = chosen.resourceKind;
  req.approvedAtTick = state.tick;
  if (chosen.resourceKind === 'asset') {
    const asset = state.assets.find((a) => a.id === chosen.resourceId);
    if (asset && asset.status === 'Available') { asset.status = 'En-route'; asset.deployedAtTick = state.tick; }
  } else {
    const team = state.ndrfTeams.find((t) => t.id === chosen.resourceId);
    if (team && team.status === 'Assigned') {
      team.status = 'En-route';
      team.assignedIncidentId = req.incidentId;
      team.etaHours = chosen.etaHrs;
      const task: LiveTask = { id: `assist-task-${req.id}`, teamId: team.id, targetEtaHours: chosen.etaHrs, completed: false };
      state.tasks.push(task);
      req.linkedTaskId = task.id;
    }
  }
  transitionTo(state, req, 'approved', recordEvent, `Approved by ${approvedBy}; tasked to ${chosen.resourceName}.`);
  return req;
}

/** The "Show rejected-request path" demo action — deliberately resolves a still-`requested` request as
 * Rejected or Unavailable, bypassing the rng roll entirely (works regardless of Demo Mode), so a
 * presenter can show the alternative-suggestion path on demand instead of waiting for it to occur
 * naturally. Both outcomes are already reachable directly from `requested` per
 * `ASSISTANCE_ALLOWED_TRANSITIONS`, so this is a normal transition, not a special case for the guard. */
export function forceAssistanceOutcome(
  state: SimulationState, requestId: string, outcome: 'rejected' | 'unavailable', recordEvent: RecordEventFn, note?: string,
): AssistanceRequest | undefined {
  const req = state.assistanceRequests.find((r) => r.id === requestId);
  if (!req || req.status !== 'requested') return req;
  transitionTo(state, req, outcome, recordEvent, note ?? 'Demo: scripted outcome to show the alternative path.');
  return req;
}

function moverKindForAsset(category: string): 'vehicle' | 'boat' | 'helicopter' {
  if (/helicopter|air/i.test(category)) return 'helicopter';
  if (/boat|cutter|craft|vessel/i.test(category)) return 'boat';
  return 'vehicle';
}

/** Changes the incident's counts the only way a mission ever does: stranded down (via rescue/evacuate,
 * `requiringMedical` down via medical), rescued/evacuated/assisted up — by mutating the SAME village
 * (and, for medical, relief-camp) fields the KPI engine and the incident's own derived counts already
 * read, so nothing here is a second, independently-drifting ledger. */
/** Places up to `count` people from `villageId` into whichever relief camps have room, nearest-least-
 * full first, never pushing any camp's `occupancy` past its `capacity`. Returns how many were actually
 * placed — any remainder (every camp full) is left unplaced rather than overflowing one. */
function assignToCampsWithRoom(state: SimulationState, villageId: string, count: number): number {
  let remaining = count;
  const camps = [...state.reliefCamps].sort((a, b) => a.occupancy / a.capacity - b.occupancy / b.capacity);
  for (const camp of camps) {
    if (remaining <= 0) break;
    const room = Math.max(0, camp.capacity - camp.occupancy);
    const give = Math.min(remaining, room);
    if (give <= 0) continue;
    camp.assignedFrom[villageId] = (camp.assignedFrom[villageId] ?? 0) + give;
    camp.occupancy = Object.values(camp.assignedFrom).reduce((s, n) => s + n, 0);
    remaining -= give;
  }
  return count - remaining;
}

function applyMissionEffect(state: SimulationState, req: AssistanceRequest): void {
  const incident = state.incidents.find((i) => i.id === req.incidentId);
  if (!incident) return;
  const villages = incident.villages
    .map((v) => state.villages.find((x) => x.id === v.id))
    .filter((v): v is LiveVillage => !!v);
  const effect = ASSISTANCE_TYPES[req.assistanceType].effect;

  if (effect === 'clear_road') {
    const blocked = incident.roads.find((r) => r.status !== 'open');
    // A mission's own completion time is seeded/probabilistic (SLA, mobilisation, travel), while the
    // Peak-response checkpoint is a fixed tick — letting a lucky-timed clear_road mission finish before
    // that tick used to resolve the hazard's own onset-scripted cutoff early, making Humanitarian Needs
    // and Villages Cut Off read 0 at Peak response on some seeds and not others. The real response
    // genuinely cannot have fully cleared the primary blockage before the incident has even peaked, so
    // the mission can't complete this particular effect until Peak response has passed.
    if (blocked && state.tick >= PHASE_TICKS[state.hazard].peak_response) { setRoadStatus(state, blocked.id, 'open', state.tick); return; }
    // No road to clear yet (either genuinely none blocked, or one is blocked but it's too early in the
    // incident for this to resolve) — fall through to a rescue effect instead of doing nothing.
  }

  let remaining = MISSION_CAPACITY;
  if (effect === 'medical') {
    for (const v of villages) {
      if (remaining <= 0) break;
      const give = Math.min(remaining, v.missing);
      if (give <= 0) continue;
      v.missing -= give;
      remaining -= give;
      if (state.reliefCamps.length > 0) assignToCampsWithRoom(state, v.id, give);
    }
    return;
  }
  const field: 'rescued' | 'evacuated' = effect === 'evacuate' ? 'evacuated' : 'rescued';
  for (const v of villages) {
    if (remaining <= 0) break;
    const strandedHere = Math.max(0, v.population - v.evacuated - v.rescued);
    const give = Math.min(remaining, strandedHere);
    if (give <= 0) continue;
    v[field] += give;
    remaining -= give;
  }
}

function releaseResource(state: SimulationState, req: AssistanceRequest): void {
  if (req.chosenOptionIndex === undefined) return;
  const chosen = req.routeOptions[req.chosenOptionIndex];
  if (!chosen) return;
  if (chosen.resourceKind === 'asset') {
    const asset = state.assets.find((a) => a.id === chosen.resourceId);
    if (asset) { asset.status = 'Available'; asset.moverId = undefined; }
  } else {
    const team = state.ndrfTeams.find((t) => t.id === chosen.resourceId);
    if (team) {
      team.status = 'Completed';
      team.completedAtTick = state.tick;
      team.totalMissionsCompleted += 1;
      team.assignedIncidentId = undefined;
      team.etaHours = undefined;
    }
    if (req.linkedTaskId) {
      const task = state.tasks.find((t) => t.id === req.linkedTaskId);
      if (task) {
        task.completed = true;
        task.withinTarget = (req.completedAtTick! - req.requestedAtTick) <= Math.round(chosen.etaHrs * TICKS_PER_SIMULATED_HOUR * 1.2);
      }
    }
  }
}

/** Advances every open request by one tick — Approved waits out its chosen resource's own mobilisation
 * time, then Deployed glides (for an asset) or marches (an NDRF team moves via the existing
 * `advanceNdrfPositions` rule, driven by its own `status`) for the chosen travel time, then the mission
 * resolves: counts move, the resource returns to Available/Completed, and a small scripted chance of
 * `outcome: 'failed'` keeps After-Action's "completed or failed" distinction real. */
export function advanceAssistanceRequests(state: SimulationState, rng: ReturnType<typeof createRng>, recordEvent: RecordEventFn): void {
  for (const req of state.assistanceRequests) {
    if (req.chosenOptionIndex === undefined) continue;
    const chosen = req.routeOptions[req.chosenOptionIndex];
    if (!chosen) continue;

    if (req.status === 'approved') {
      req.mobilisingAtTick = state.tick;
      transitionTo(state, req, 'mobilising', recordEvent, 'Mobilisation started.');
      if (chosen.resourceKind === 'asset') {
        const asset = state.assets.find((a) => a.id === chosen.resourceId);
        const incident = state.incidents.find((i) => i.id === req.incidentId);
        if (asset && incident) {
          const mover: LiveMover = {
            id: `assist-mover-${req.id}`, kind: moverKindForAsset(asset.category), name: asset.name,
            path: [asset.pos, incident.location.pos], progress: 0, pos: asset.pos,
          };
          state.movers.push(mover);
          req.moverId = mover.id;
          asset.moverId = mover.id;
        }
      }
      continue;
    }

    if (req.status === 'mobilising') {
      const mobilisationTicks = Math.round(chosen.mobilisationHrs * TICKS_PER_SIMULATED_HOUR);
      if (state.tick - req.mobilisingAtTick! >= mobilisationTicks) {
        req.deployedAtTick = state.tick;
        transitionTo(state, req, 'deployed', recordEvent, 'Deployed — en route to the incident.');
        if (chosen.resourceKind === 'asset') {
          const asset = state.assets.find((a) => a.id === chosen.resourceId);
          if (asset) asset.status = 'Deployed';
        } else {
          const team = state.ndrfTeams.find((t) => t.id === chosen.resourceId);
          if (team) team.status = 'On-site';
        }
      }
      continue;
    }

    if (req.status === 'deployed') {
      const travelTicks = Math.max(1, Math.round(chosen.travelHrs * TICKS_PER_SIMULATED_HOUR));
      const elapsed = state.tick - req.deployedAtTick!;
      if (elapsed >= travelTicks) {
        const failed = rng() < MISSION_FAIL_CHANCE;
        if (!failed) applyMissionEffect(state, req);
        req.outcome = failed ? 'failed' : 'success';
        req.completedAtTick = state.tick;
        transitionTo(state, req, 'completed', recordEvent, failed ? 'Mission could not be completed.' : 'Mission completed successfully.');
        releaseResource(state, req);
        if (req.moverId) state.movers = state.movers.filter((m) => m.id !== req.moverId);
      } else if (req.moverId) {
        const mover = state.movers.find((m) => m.id === req.moverId);
        if (mover) {
          mover.progress = Math.min(1, elapsed / travelTicks);
          mover.pos = interpolatePath(mover.path, mover.progress);
        }
      }
    }
  }
}
