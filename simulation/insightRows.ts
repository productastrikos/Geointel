import type { LatLng, Severity, AssistanceRequest } from '@shared';
import type { SimulationState } from './types.js';
import {
  criticalZoneDistricts, resourceShortageItems, pendingRescueTeams, pendingConvoysList,
  blockedRoadsList, openLessonsList, unmetRequirementDistricts, unresolvedIncidentEvents,
  missingPersonEntries, unassessedLocationsCount,
} from './kpiDerive.js';
import { roadClearanceHoursRemaining, roadClearanceCause, roadClearanceCrew, roadAlternateName } from './roadClearance.js';

export interface InsightRowSpec {
  id: string;
  kind: string;
  title: string;
  district?: string;
  status: string;
  severity?: Severity;
  reportingAgency: string;
  pos?: LatLng;
  fields: Record<string, string | number>;
  lastUpdatedAt: string;
}

const HAZARD_LABEL: Record<SimulationState['hazard'], string> = { cyclone: 'Cyclone', flood: 'Flood', landslide: 'Landslide', seismic: 'Earthquake' };

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** A pure function of `tick` (never wall-clock), duplicated from `rules.ts`/`state.ts` rather than
 * imported, to avoid insightRows.ts depending on rules.ts for one line. See rules.ts's own istAt
 * for why this stays 1 tick = 1 real second rather than matching TICKS_PER_SIMULATED_HOUR. */
function istAt(tick: number): string {
  const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
  return new Date(SIM_EPOCH_MS + tick * 1000 + 5.5 * 3600 * 1000).toISOString().replace('Z', '+05:30');
}

/** The asset's real owning agency (NDRF, SDRF, IAF, Army, Navy, District Administration, …) — the
 * fixtures' own `Asset.owner` field — not the asset's own name, which is what "Reporting agency" used
 * to show here (e.g. "Rescue boats (fleet)" instead of "SDRF"). */
function assetAgency(state: SimulationState, assetId: string, fallback: string): string {
  return state.assets.find((a) => a.id === assetId)?.owner ?? fallback;
}

/** Repeats `items` to produce exactly `n` rows (cycling once the pool is exhausted) — only needed
 * for the two kinds whose count isn't already the length of a real filtered entity list. */
function takeN<T>(items: T[], n: number): T[] {
  if (n <= 0 || items.length === 0) return [];
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(items[i % items.length]);
  return out;
}

/**
 * Builds every "table KPI" row, live, from the one simulation state — the row count for each kind is
 * either the exact length of the same filtered list `kpiDerive.ts` counts for that KPI, or (for the two
 * synthetic kinds) built to that exact count. This is what guarantees "table row count == KPI card
 * value" every tick, by construction, not by coincidence.
 */
export function deriveOperationalInsights(state: SimulationState): Record<string, InsightRowSpec[]> {
  const at = state.at;
  const primaryDistrict = state.districts[0]?.name;
  const hazardLabel = HAZARD_LABEL[state.hazard];

  const critical_zone: InsightRowSpec[] = criticalZoneDistricts(state).map((d) => ({
    id: `critical_zone-${d.name}`, kind: 'critical_zone', title: d.name, district: d.name,
    status: d.severity === 'critical' ? 'Critical' : 'High', severity: d.severity,
    reportingAgency: 'NRSC–ISRO Bhuvan / NDEM', pos: d.center, lastUpdatedAt: at,
    fields: { Zone: d.name, District: d.name, Hazard: hazardLabel, 'Population at risk': d.populationAffected, 'Last assessed': at.slice(0, 10) },
  }));

  const unassessedCount = unassessedLocationsCount(state);
  const unassessedPool = state.villages;
  const unassessed_location: InsightRowSpec[] = takeN(unassessedPool.length ? unassessedPool : [undefined], unassessedCount).map((v, i) => {
    const label = v ? (i < unassessedPool.length ? v.name : `${v.name} (review ${Math.floor(i / unassessedPool.length) + 1})`) : `Zone ${i + 1}`;
    return {
      id: `unassessed_location-${i}`, kind: 'unassessed_location', title: label, district: primaryDistrict,
      status: 'Pending assessment', reportingAgency: 'DDMA / DEOC', pos: v?.pos, lastUpdatedAt: at,
      fields: { Location: label, District: primaryDistrict ?? '—' },
    };
  });

  const missing_person: InsightRowSpec[] = missingPersonEntries(state).map((entry, i) => {
    const caseId = `MP-${state.hazard.slice(0, 2).toUpperCase()}-${1000 + i}`;
    return {
      id: `missing_person-${i}`, kind: 'missing_person', title: caseId, district: primaryDistrict,
      status: 'Open', severity: 'high', reportingAgency: 'Police Department', pos: entry.village.pos, lastUpdatedAt: at,
      fields: { 'Case ID': caseId, 'Last seen place': entry.village.name, 'Reported by': 'District EOC' },
    };
  });

  const resource_shortage: InsightRowSpec[] = resourceShortageItems(state).map((s) => {
    const available = Math.round(s.pct * 10);
    // A stable per-item requirement (varies item to item, not the same round 1000 for everything),
    // not re-rolled each tick — otherwise "Gap" would jump around even while availability holds still.
    const required = 500 + (hashStr(s.id) % 9) * 500;
    return {
      id: `resource_shortage-${s.id}`, kind: 'resource_shortage', title: s.name, district: primaryDistrict,
      status: s.tone === 'danger' ? 'Critical shortage' : 'Low stock', severity: s.tone === 'danger' ? 'critical' : 'medium',
      reportingAgency: 'District Relief Requirement Reports', lastUpdatedAt: at,
      fields: { Item: s.name, District: primaryDistrict ?? '—', Required: required, Available: available, Gap: required - available, 'ETA of replenishment': `${s.hoursLeft}h`, 'Requesting agency': 'District Administration' },
    };
  });

  const pending_rescue_mission: InsightRowSpec[] = pendingRescueTeams(state).map((t) => {
    const missionId = `RM-${t.id.slice(0, 6)}`;
    return {
      id: `pending_rescue_mission-${t.id}`, kind: 'pending_rescue_mission', title: missionId, district: primaryDistrict,
      status: 'Assigned', severity: t.responseHrs > 3 ? 'high' : 'medium', reportingAgency: 'NDRF / DEOC Mission Register', pos: t.pos, lastUpdatedAt: at,
      fields: { 'Mission ID': missionId, Location: t.task || t.battalion, Priority: t.responseHrs > 3 ? 'High' : 'Medium', 'Requested at': at, 'Assigned team': t.battalion, ETA: `${t.responseHrs}h` },
    };
  });

  const pending_delivery: InsightRowSpec[] = pendingConvoysList(state).map((c) => {
    const deliveryId = `DEL-${c.id.slice(0, 6)}`;
    const statusLabel = c.delayed ? 'Delayed' : 'In transit';
    return {
      id: `pending_delivery-${c.id}`, kind: 'pending_delivery', title: deliveryId, district: primaryDistrict,
      status: statusLabel, severity: c.delayed ? 'high' : 'medium', reportingAgency: 'Logistics Dispatch & Delivery Records', pos: c.pos, lastUpdatedAt: at,
      fields: { 'Delivery ID': deliveryId, Item: c.load, Quantity: c.quantity ?? '—', From: c.origin, To: c.destination, 'Dispatched at': istAt(c.dispatchedAtTick ?? state.tick), ETA: c.eta, Status: statusLabel },
    };
  });

  const blocked_route: InsightRowSpec[] = blockedRoadsList(state).map((r) => {
    const clearanceEtaH = roadClearanceHoursRemaining(state, r);
    return {
      id: `blocked_route-${r.id}`, kind: 'blocked_route', title: r.name, district: primaryDistrict,
      status: r.status === 'blocked' ? 'Blocked' : 'Damaged', severity: 'high', reportingAgency: 'District Administration / PWD / BRO', lastUpdatedAt: at,
      fields: {
        Route: r.name, Cause: roadClearanceCause(state.hazard, r.id), 'Reported by': 'PWD field team',
        'Crew assigned': roadClearanceCrew(r.id), 'Estimated clearance': `${clearanceEtaH}h`, 'Alternate route': roadAlternateName(state, r),
      },
    };
  });

  const unmet_requirement: InsightRowSpec[] = unmetRequirementDistricts(state).map((p) => {
    const requestId = `REQ-${p.district}`;
    return {
      id: `unmet_requirement-${p.district}`, kind: 'unmet_requirement', title: requestId, district: p.district,
      status: 'Open', severity: p.gapSeverity, reportingAgency: 'District Needs Assessment Reports', lastUpdatedAt: at,
      fields: { 'Request ID': requestId, Village: p.district, Need: 'Food, water and shelter materials', 'Requested at': at, 'Age (days)': Math.round(state.tick / 86400) },
    };
  });

  const unresolved_incident: InsightRowSpec[] = unresolvedIncidentEvents(state).map((e, i) => {
    const incidentId = `INC-${e.tick}`;
    return {
      id: `unresolved_incident-${e.tick}-${i}`, kind: 'unresolved_incident', title: `${e.kind} — tick ${e.tick}`, district: primaryDistrict,
      status: 'Open', severity: 'high', reportingAgency: 'Incident Management Register', lastUpdatedAt: at,
      fields: { 'Incident ID': incidentId, Location: primaryDistrict ?? '—', 'Reported at': e.at, Severity: 'High' },
    };
  });

  const outstanding_recommendation: InsightRowSpec[] = openLessonsList(state).map((l) => ({
    id: `outstanding_recommendation-${l.id}`, kind: 'outstanding_recommendation', title: l.recommendation.slice(0, 60), district: primaryDistrict,
    status: 'Outstanding', severity: 'medium', reportingAgency: 'After-Action Review Reports', lastUpdatedAt: at,
    fields: { Recommendation: l.recommendation, 'Linked gap': l.gapTitle ?? '—', Owner: 'Training', 'Due date': at.slice(0, 10) },
  }));

  // The same compressed scale `simulation/assistance.ts` uses, duplicated here (not imported, to avoid
  // insightRows.ts depending on assistance.ts) just to turn tick deltas back into readable hours.
  const TICKS_PER_SIMULATED_HOUR = 400 / 72;

  /** Within SLA / breached / closed — computed the same way regardless of whether the request is
   * still open or already resolved, so this column keeps meaning something after the fact instead of
   * going blank the moment a request completes. */
  function slaState(r: AssistanceRequest): string {
    if (r.status === 'rejected' || r.status === 'unavailable') return 'Closed — no mission tasked';
    const endTick = r.completedAtTick ?? state.tick;
    const withinSla = endTick - r.requestedAtTick <= r.slaTicks;
    if (r.status === 'completed') return withinSla ? 'Completed within SLA' : 'Completed — SLA breached';
    return withinSla ? 'Within SLA' : 'SLA breached';
  }

  // Every request ever raised against this scenario — whatever its current status — so this table
  // shows the full "tasked to NDRF/SDRF & assets" lifecycle (requested through completed/rejected),
  // not just a slice of the middle of it, and updates in place as each one's status progresses.
  const assistance_request: InsightRowSpec[] = state.assistanceRequests.map((r) => {
    const chosen = r.chosenOptionIndex !== undefined ? r.routeOptions[r.chosenOptionIndex] : undefined;
    return {
      id: `assistance_request-${r.id}`, kind: 'assistance_request', title: r.id, district: primaryDistrict,
      status: r.status, severity: r.priority === 'info' ? 'low' : r.priority, reportingAgency: r.requestingAgency, lastUpdatedAt: at,
      fields: {
        'Request ID': r.id, Incident: r.incidentId, Type: r.assistanceTypeLabel, Agency: r.requestingAgency,
        Resource: chosen ? `${chosen.resourceName} (${chosen.resourceKind === 'ndrf_team' ? 'NDRF/SDRF' : 'Asset'})` : '—',
        ETA: chosen ? `${chosen.etaHrs}h` : '—', 'Requested at': r.requestedAt, 'SLA state': slaState(r),
      },
    };
  });

  const mission_outcome: InsightRowSpec[] = [
    ...state.assistanceRequests
      .filter((r) => r.status === 'completed')
      .map((r) => {
        const chosen = r.chosenOptionIndex !== undefined ? r.routeOptions[r.chosenOptionIndex] : undefined;
        const plannedHrs = chosen?.etaHrs ?? 0;
        const actualHrs = r.completedAtTick !== undefined ? Math.round(((r.completedAtTick - r.requestedAtTick) / TICKS_PER_SIMULATED_HOUR) * 10) / 10 : plannedHrs;
        const gap = r.supersedesRequestId ? 'An earlier attempt was Rejected/Unavailable before this one was approved.' : '—';
        return {
          id: `mission_outcome-${r.id}`, kind: 'mission_outcome', title: r.id, district: primaryDistrict,
          status: r.outcome === 'failed' ? 'Failed' : 'Completed', severity: (r.outcome === 'failed' ? 'high' : 'low') as Severity,
          reportingAgency: r.requestingAgency, lastUpdatedAt: at,
          fields: {
            'Request ID': r.id, Incident: r.incidentId, Type: r.assistanceTypeLabel, Agency: r.requestingAgency,
            'Planned response (h)': plannedHrs, 'Actual response (h)': actualHrs, Outcome: r.outcome ?? 'success', Gaps: gap,
          },
        };
      }),
    // Routine background missions (simulation/routineMissions.ts) show up here too, once complete —
    // same "mission outcome" table, since they're a real dispatch against real inventory, not a
    // separate, second-class record.
    ...state.routineMissions
      .filter((m) => m.status === 'completed')
      .map((m) => {
        const plannedHrs = Math.round((m.legTicks / TICKS_PER_SIMULATED_HOUR) * 10) / 10;
        const actualHrs = m.completedAtTick !== undefined ? Math.round(((m.completedAtTick - m.startedAtTick) / TICKS_PER_SIMULATED_HOUR) * 10) / 10 : plannedHrs;
        const agency = assetAgency(state, m.assetId, m.assetName);
        return {
          id: `mission_outcome-${m.id}`, kind: 'mission_outcome', title: m.id, district: primaryDistrict,
          status: 'Completed', severity: 'low' as Severity, reportingAgency: agency, lastUpdatedAt: at,
          fields: {
            'Request ID': m.id, Incident: '— (routine dispatch)', Type: m.label, Agency: agency,
            'Planned response (h)': plannedHrs, 'Actual response (h)': actualHrs, Outcome: 'success', Gaps: '—',
          },
        };
      }),
  ];

  const routine_mission: InsightRowSpec[] = state.routineMissions
    .filter((m) => m.status !== 'completed')
    .map((m) => {
      const agency = assetAgency(state, m.assetId, m.assetName);
      return {
        id: `routine_mission-${m.id}`, kind: 'routine_mission', title: m.label, district: primaryDistrict,
        status: m.status === 'en_route' ? 'En route' : 'Returning', severity: 'low', reportingAgency: agency, lastUpdatedAt: at,
        fields: {
          Mission: m.label, Asset: m.assetName, Destination: m.targetName,
          // The mission's own real start time (simulation clock), not "now" — a bug this closes:
          // this used to read `at` (the current tick's time), which meant every still-running mission
          // showed the same ever-advancing "just started" timestamp instead of when it actually began.
          'Started at': istAt(m.startedAtTick),
        },
      };
    });

  return {
    critical_zone, unassessed_location, missing_person, resource_shortage, pending_rescue_mission,
    pending_delivery, blocked_route, unmet_requirement, unresolved_incident, outstanding_recommendation,
    assistance_request, mission_outcome, routine_mission,
  };
}

export interface OperationalInsightQuery {
  district?: string;
  status?: string;
  search?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

/**
 * The one filter/search/sort implementation behind `GET /operational-insights` — pulled out so the
 * browser-only static engine (`src/simulation/staticRunner.ts`, no server to call) can produce the
 * identical `{ kind, columns, rows }` shape locally from the same live state, instead of either
 * duplicating this logic or leaving those tables permanently stuck on a failed REST call offline.
 */
export function queryOperationalInsights(
  state: SimulationState, kind: string, query: OperationalInsightQuery = {},
): { kind: string; columns: string[]; rows: InsightRowSpec[] } {
  const rows = deriveOperationalInsights(state)[kind] ?? [];
  let result = rows;

  if (query.district) result = result.filter((r) => r.district === query.district);
  if (query.status) result = result.filter((r) => r.status === query.status);
  if (query.search) {
    const needle = query.search.toLowerCase();
    result = result.filter((r) =>
      r.title.toLowerCase().includes(needle) ||
      Object.values(r.fields).some((v) => String(v).toLowerCase().includes(needle)));
  }
  if (query.sortBy) {
    const key = query.sortBy;
    const dir = query.sortDir === 'desc' ? -1 : 1;
    result = [...result].sort((a, b) => {
      const av = key === 'title' || key === 'status' || key === 'district' ? (a as never)[key] ?? '' : a.fields[key] ?? '';
      const bv = key === 'title' || key === 'status' || key === 'district' ? (b as never)[key] ?? '' : b.fields[key] ?? '';
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
    });
  }

  const columns = rows.length > 0 ? Object.keys(rows[0].fields) : [];
  return { kind, columns, rows: result };
}

/**
 * Fix Round F item 2: the After-Action "Agency workload" chart was still reading static seed JSON,
 * never the live engine. The real signal for "who's carrying the most right now" is the generic
 * inter-agency request flow's own `agency` field (`state.requests`, supply-gap requests from
 * `rules.ts`'s sector aggregation — a real responsible agency per shortage, not invented) — every
 * still-open one is live work that agency hasn't cleared yet. Returns the shape `execCharts.agencyWorkload`
 * already uses ({label, value}[]), so the chart component needs no change beyond its data source.
 */
export function deriveAgencyWorkload(state: SimulationState): { label: string; value: number }[] {
  const counts = new Map<string, number>();
  for (const r of state.requests) {
    if (r.fulfilled) continue;
    counts.set(r.agency, (counts.get(r.agency) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
}
