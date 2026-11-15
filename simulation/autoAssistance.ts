import { createAssistanceRequest, approveAssistanceRequest, requestNextAlternative, suggestedAssistanceType } from './assistance.js';
import type { SimulationState } from './types.js';
import type { AssistanceRequestStatus, AlertSeverityValue, Severity } from '@shared';

type RecordEventFn = (e: { kind: string; entityType: string; entityId?: string; data: Record<string, unknown> }) => void;

/** Tags every request this dispatcher raises and approves itself, distinct from one a human raises
 * through the Request Assistance form — so a human's own request only ever moves through the
 * RBAC-gated manual approval flow (`server/modules/assistance/routes.ts`), never auto-approved behind
 * their back. This dispatcher only ever drives requests carrying this tag. */
const AUTO_DISPATCH_ROLE = 'Auto-dispatch (local-first rule)';
const AUTO_DISPATCH_AGENCY = 'District EOC (auto-tasking)';
/** How many auto-dispatched requests stay in flight at any time, once there's real incident work to
 * task — the same "keep at least N active" shape `advanceRoutineMissions` already uses for routine
 * background dispatch, just applied to the real `AssistanceRequest` pipeline instead of a cosmetic one. */
const MIN_ACTIVE_AUTO_REQUESTS = 3;
/** Total auto-requests (including rejected/unavailable follow-ups) an incident can ever accumulate —
 * bounds re-tasking growth so it still respects simulation.test.ts's 20x-incident-count ceiling. */
const MAX_AUTO_REQUESTS_PER_INCIDENT = 4;

const SEVERITY_RANK: Record<Severity, number> = { critical: 3, high: 2, medium: 1, low: 0 };
const SEVERITY_TO_PRIORITY: Record<Severity, AlertSeverityValue> = { critical: 'critical', high: 'high', medium: 'medium', low: 'info' };

function isActive(status: AssistanceRequestStatus): boolean {
  return status === 'requested' || status === 'approved' || status === 'mobilising' || status === 'deployed';
}

/**
 * The engine's own background requester/dispatcher for `AssistanceRequest` — never user-initiated,
 * the real counterpart to `advanceRoutineMissions`' background asset dispatch. Reported incidents
 * otherwise sit with no request against them at all unless a human opens the Request Assistance form,
 * which is what left the NDRF module's "Assistance Requests" table and "Rescue Missions Pending" table
 * permanently empty once nobody was operating the UI (see README "Known simplifications" / the bug
 * report this closes). Reuses the exact same request/approval/alternative rules a human's own request
 * goes through (`createAssistanceRequest`/`approveAssistanceRequest`/`requestNextAlternative` in
 * `assistance.ts`) — including `approveAssistanceRequest`'s own "local-first" resource comparison
 * (sorted by available-then-nearest-ETA) and the full requested → approved → mobilising → deployed →
 * completed sequence, or requested → rejected/unavailable → a fresh alternative request. Nothing here
 * is a second, parallel data model; it only ever calls the same mutation primitives a human's own
 * approval does.
 */
export function advanceAutoAssistance(state: SimulationState, recordEvent: RecordEventFn): void {
  // Keep every auto-raised request progressing on its own — approve a freshly "requested" one, or
  // follow up a Rejected/Unavailable one with the next alternative, exactly as a dispatcher working
  // through their queue would.
  const alreadySuperseded = new Set(state.assistanceRequests.map((r) => r.supersedesRequestId).filter(Boolean));
  for (const req of state.assistanceRequests) {
    if (req.requestedByRole !== AUTO_DISPATCH_ROLE) continue;
    if (req.status === 'requested') approveAssistanceRequest(state, req.id, 'Auto-dispatch', recordEvent);
    else if ((req.status === 'rejected' || req.status === 'unavailable') && !alreadySuperseded.has(req.id)) {
      requestNextAlternative(state, req.id, recordEvent);
    }
  }

  const activeAutoCount = state.assistanceRequests.filter((r) => r.requestedByRole === AUTO_DISPATCH_ROLE && isActive(r.status)).length;
  let need = MIN_ACTIVE_AUTO_REQUESTS - activeAutoCount;
  if (need <= 0) return;

  // Never raise a second request (auto or human) against an incident that already has one actively
  // tracking it right now — keyed on isActive, not "ever had any request": an incident whose one and
  // only request has already completed/resolved is eligible again (up to the per-incident cap below),
  // since a real incident commonly needs more than one response over its lifetime. Locking an incident
  // out forever the moment its first-ever request resolved was why every NDRF team returned to standby
  // by ~tick 50 and then sat `Assigned` for the rest of any run — once this scenario's small, fixed
  // incident roster was exhausted once, nothing ever re-tasked them (see "Teams active" bug). Capped
  // at MAX_AUTO_REQUESTS_PER_INCIDENT total (not just active) so this still respects the bounded-growth
  // invariant simulation.test.ts guards (assistanceRequests.length staying within 20x incident count) —
  // uncapped re-tasking kept regenerating requests indefinitely and blew well past that bound.
  const activeIncidentIds = new Set(state.assistanceRequests.filter((r) => isActive(r.status)).map((r) => r.incidentId));
  const autoRequestCountByIncident = new Map<string, number>();
  for (const r of state.assistanceRequests) {
    if (r.requestedByRole !== AUTO_DISPATCH_ROLE) continue;
    autoRequestCountByIncident.set(r.incidentId, (autoRequestCountByIncident.get(r.incidentId) ?? 0) + 1);
  }
  const candidates = state.incidents
    .filter((i) => i.status === 'open' && !activeIncidentIds.has(i.id)
      && (autoRequestCountByIncident.get(i.id) ?? 0) < MAX_AUTO_REQUESTS_PER_INCIDENT)
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || a.reportedAtTick - b.reportedAtTick);

  for (const incident of candidates) {
    if (need <= 0) break;
    const assistanceType = suggestedAssistanceType(incident.type);
    const req = createAssistanceRequest(
      state, incident.id, assistanceType,
      'Auto-raised: incident reported with no response yet tracked against it.',
      SEVERITY_TO_PRIORITY[incident.severity], AUTO_DISPATCH_AGENCY, AUTO_DISPATCH_ROLE, recordEvent,
    );
    if (req) need -= 1;
  }
}
