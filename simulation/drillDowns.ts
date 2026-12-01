import type { SimulationState } from './types.js';
import type { TileStatus } from './coreTiles.js';
import { ASSISTANCE_TYPES } from './assistance.js';
import { roadClearanceHoursRemaining, roadClearanceCause, roadClearanceCrew, roadAlternateName } from './roadClearance.js';
import { deriveHumanitarianNeeds, SPHERE_STANDARDS } from './humanitarianNeeds.js';
import { rescueAssetKind, nearestDistrictName } from './hazardTiles.js';
import { aftershockOutlook, quakeRainSlopeRisk, pct } from './compoundRisk.js';

const TICKS_PER_HOUR = 400 / 72;
const ticksToHours = (ticks: number) => ticks / TICKS_PER_HOUR;

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export interface DrillDownRow {
  cells: string[];
  status?: TileStatus;
}
export interface DrillDownSection {
  heading: string;
  columns: string[];
  rows: DrillDownRow[];
  /** Shown instead of a table whenever `rows` is empty — this engine never renders a table with zero
   * rows and no explanation (brief Stage 3: "no empty tables ever"). */
  emptyText: string;
}
export interface DrillDownContent {
  kind: string;
  title: string;
  summary: string;
  sections: DrillDownSection[];
}

function section(heading: string, columns: string[], rows: DrillDownRow[], emptyText: string): DrillDownSection {
  return { heading, columns, rows, emptyText };
}

// =================================================================================================
// CORE 5
// =================================================================================================

function emergencyCallsDrillDown(state: SimulationState): DrillDownContent {
  const byDistrict = new Map<string, number>();
  const byType = new Map<string, number>();
  for (const c of state.emergencyCalls) {
    const district = nearestDistrictName(state, c.pos);
    byDistrict.set(district, (byDistrict.get(district) ?? 0) + 1);
    byType.set(c.type, (byType.get(c.type) ?? 0) + 1);
  }
  const unanswered = state.emergencyCalls.filter((c) => !c.answered).sort((a, b) => a.receivedAtTick - b.receivedAtTick);
  // Every category, not just the top 3 (Fix Round F item 3) — a top-3-only cut made this section's
  // own displayed sum fall short of the district breakdown's sum (both count the same tracked calls,
  // so they must agree exactly); there are only 4 call types total, so showing all of them costs
  // nothing and removes the mismatch at its root rather than re-labelling it as "top 3 of N".
  const allTypes = [...byType.entries()].sort((a, b) => b[1] - a[1]);

  return {
    kind: 'emergency_calls', title: 'Emergency Calls Received',
    summary: `${state.emergencyCallsTotal.toLocaleString('en-IN')} calls received since scenario start (${state.emergencyCalls.length} currently tracked), ${unanswered.length} currently unanswered.`,
    sections: [
      section('Calls by district/block', ['District/Block', 'Calls'],
        [...byDistrict.entries()].sort((a, b) => b[1] - a[1]).map(([district, n]) => ({ cells: [district, String(n)] })),
        'No calls logged yet.'),
      section('Calls by category', ['Category', 'Calls'],
        allTypes.map(([t, n]) => ({ cells: [t.replace('_', ' '), String(n)] })),
        'No calls logged yet.'),
      section('Unanswered queue', ['Area', 'Type', 'Waiting'],
        unanswered.map((c) => ({
          cells: [c.area, c.type.replace('_', ' '), `${Math.round(ticksToHours(state.tick - c.receivedAtTick) * 60)} min`],
          status: ticksToHours(state.tick - c.receivedAtTick) * 60 > 30 ? 'red' : 'amber',
        })),
        'No unanswered calls at this moment — queue is clear.'),
    ],
  };
}

function medianLocal(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function avgResponseTimeDrillDown(state: SimulationState): DrillDownContent {
  const open = state.assistanceRequests.filter((r) => r.deployedAtTick === undefined && r.status !== 'rejected' && r.status !== 'unavailable' && r.status !== 'completed');
  const deployed = state.assistanceRequests.filter((r) => r.deployedAtTick !== undefined);
  const deployTimes = deployed.map((r) => ticksToHours(r.deployedAtTick! - r.requestedAtTick));
  const medianHr = medianLocal(deployTimes);
  const longestOpenHr = open.length > 0 ? Math.max(...open.map((r) => ticksToHours(state.tick - r.requestedAtTick))) : 0;

  const byDistrict = new Map<string, number>();
  for (const r of open) {
    const incident = state.incidents.find((i) => i.id === r.incidentId);
    const district = incident ? nearestDistrictName(state, incident.location.pos) : 'Unknown';
    byDistrict.set(district, (byDistrict.get(district) ?? 0) + 1);
  }

  const rows: DrillDownRow[] = open.map((r) => {
    const tmpl = ASSISTANCE_TYPES[r.assistanceType];
    const hasMatching = tmpl ? state.assets.some((a) => tmpl.categoryMatch.test(a.category) && a.status === 'Available') : true;
    const waitedHr = ticksToHours(state.tick - r.requestedAtTick);
    const gap = r.assignedResourceId ? 'Resource assigned, en route' : hasMatching ? 'Matching asset available, not yet dispatched' : 'No matching asset currently available';
    return {
      cells: [r.assistanceTypeLabel, r.requestingAgency, `${waitedHr.toFixed(1)}h`, gap],
      status: waitedHr > 4 ? 'red' : waitedHr > 2 ? 'amber' : 'green',
    };
  });
  const districtOf = (incidentId: string) => {
    const incident = state.incidents.find((i) => i.id === incidentId);
    return incident ? nearestDistrictName(state, incident.location.pos) : 'Unknown';
  };
  const timesByDistrict = new Map<string, number[]>();
  for (const r of deployed) {
    const d = districtOf(r.incidentId);
    const list = timesByDistrict.get(d) ?? [];
    list.push(ticksToHours(r.deployedAtTick! - r.requestedAtTick));
    timesByDistrict.set(d, list);
  }
  const toneFor = (hr: number): DrillDownRow['status'] => (hr > 4 ? 'red' : hr > 2 ? 'amber' : 'green');
  const districtRows: DrillDownRow[] = [...timesByDistrict.entries()]
    .map(([d, t]) => ({ d, n: t.length, med: medianLocal(t) }))
    .sort((a, b) => b.med - a.med)
    .map(({ d, n, med }) => ({ cells: [d, String(n), `${med.toFixed(1)}h`], status: toneFor(med) }));
  const recentRows: DrillDownRow[] = [...deployed]
    .sort((a, b) => b.deployedAtTick! - a.deployedAtTick!)
    .slice(0, 8)
    .map((r) => {
      const hr = ticksToHours(r.deployedAtTick! - r.requestedAtTick);
      return { cells: [r.assistanceTypeLabel, r.requestingAgency, districtOf(r.incidentId), `${hr.toFixed(1)}h`], status: toneFor(hr) };
    });

  return {
    kind: 'avg_response_time', title: 'Average Response Time',
    summary: open.length > 0
      ? `Historical median dispatch time ${medianHr.toFixed(1)}h (${deployed.length} ever deployed). Separately, right now: ${open.length} request${open.length === 1 ? '' : 's'} still open, longest waiting ${longestOpenHr.toFixed(1)}h.`
      : `Historical median dispatch time ${medianHr.toFixed(1)}h (${deployed.length} ever deployed). No requests are currently open — nothing is waiting right now.`,
    sections: [
      section('Dispatch time by district', ['District', 'Dispatches', 'Median time'], districtRows, 'No dispatches recorded yet.'),
      section('Recent dispatches', ['Assistance type', 'Requesting agency', 'District', 'Time to dispatch'], recentRows, 'No dispatches recorded yet.'),
      ...(open.length > 0 ? [
        section('Open requests by district', ['District', 'Open requests'], [...byDistrict.entries()].sort((a, b) => b[1] - a[1]).map(([d, n]) => ({ cells: [d, String(n)] })), ''),
        section('Every open request', ['Assistance type', 'Requesting agency', 'Waiting', 'Capability gap'], rows, ''),
      ] : []),
    ],
  };
}

function shelterOccupancyDrillDown(state: SimulationState): DrillDownContent {
  // Supplies status per shelter is a share of the scenario-wide stock pool (this data model has no
  // per-camp inventory — the same "one real pool, stable per-site variation" convention
  // `humanitarianNeeds.ts` documents elsewhere), not a second, independently-fabricated number.
  const consumables = state.stock.filter((s) => /food|water|medic/i.test(s.name));
  const worstDays = consumables.length > 0 ? Math.min(...consumables.map((s) => s.hoursLeft / 24)) : 3;

  const withMetrics = state.reliefCamps.map((c) => {
    const pct = c.capacity > 0 ? Math.round((100 * c.occupancy) / c.capacity) : 0;
    const headroom = Math.max(0, c.capacity - c.occupancy);
    const campDays = Math.max(0, worstDays + ((hashStr(c.id) % 20) - 10) / 10);
    const suppliesOk = campDays >= 2;
    const advisory = campDays < 1 ? 'Needs supplies' : pct >= 80 ? 'Filling fast' : !suppliesOk ? 'Supplies tight' : 'OK';
    const status: TileStatus = pct >= 95 || campDays < 1 ? 'red' : pct >= 80 || !suppliesOk ? 'amber' : 'green';
    return { c, pct, headroom, campDays, advisory, status };
  });
  // Sorted by urgency (brief §6): worst status first, then highest occupancy within each status.
  withMetrics.sort((a, b) => {
    const rank: Record<TileStatus, number> = { red: 0, amber: 1, green: 2, neutral: 3 };
    return rank[a.status] !== rank[b.status] ? rank[a.status] - rank[b.status] : b.pct - a.pct;
  });
  const rows: DrillDownRow[] = withMetrics.map(({ c, pct, headroom, campDays, advisory, status }) => ({
    cells: [
      c.name, `${c.occupancy.toLocaleString('en-IN')}/${c.capacity.toLocaleString('en-IN')}`, `${pct}%`,
      headroom.toLocaleString('en-IN'), `${campDays.toFixed(1)}d`, c.washCompliant ? 'Yes' : 'No', advisory,
    ],
    status,
  }));
  return {
    kind: 'shelter_occupancy', title: 'Shelter Occupancy', summary: `${state.reliefCamps.length} relief camp${state.reliefCamps.length === 1 ? '' : 's'} tracked, sorted most urgent first.`,
    sections: [section('Shelters', ['Shelter', 'Occupancy', '% full', 'Headroom', 'Supplies', 'WASH compliant', 'Advisory'], rows, 'No relief camps set up yet.')],
  };
}

function needRowStatus(status: string): TileStatus {
  return status === 'critical' ? 'red' : status === 'deficit' || status === 'marginal' ? 'amber' : 'green';
}

function reliefSuppliesCoverDrillDown(state: SimulationState): DrillDownContent {
  const needs = deriveHumanitarianNeeds(state);
  // Consumables (brief Stage 3 follow-up §10) — water/food/medical, measured in days of cover.
  const consumableNeeds = needs.filter((n) => n.sector === 'food' || n.sector === 'water' || n.sector === 'health');
  const consumableRows: DrillDownRow[] = consumableNeeds.map((n) => ({
    cells: [n.locationName, n.sector, `${n.requirement.toLocaleString('en-IN')} ${n.unit}`, `${n.stockOnHand.toLocaleString('en-IN')} ${n.unit}`, `${n.daysOfCover}d`, n.status],
    status: needRowStatus(n.status),
  }));
  // Shelter/NFI (tarpaulins, toilets, etc.) — one-off issued items, shown as counts, never "days".
  const itemNeeds = needs.filter((n) => n.sector === 'shelter' || n.sector === 'sanitation' || n.sector === 'nfi');
  const itemRows: DrillDownRow[] = itemNeeds.map((n) => ({
    cells: [n.locationName, n.sector, `${n.requirement.toLocaleString('en-IN')} ${n.unit}`, `${n.stockOnHand.toLocaleString('en-IN')} ${n.unit}`, `${n.gap.toLocaleString('en-IN')} ${n.unit}`, n.status],
    status: needRowStatus(n.status),
  }));
  return {
    kind: 'relief_supplies_cover', title: 'Relief Supplies Sufficiency',
    summary: `Sphere Handbook minimums: ${SPHERE_STANDARDS.foodKcalPerPersonPerDay} kcal/person/day, ${SPHERE_STANDARDS.waterLitresPerPersonPerDay} L/person/day. Water/food/medical supplies are tracked in days of cover; tarpaulins, toilets and other shelter items are one-off issued items, tracked as counts, never days.`,
    sections: [
      section('Consumables cover (days), per area', ['Area', 'Sector', 'Requirement', 'On hand', 'Days of cover', 'Status'], consumableRows, 'No populated village or camp sites currently tracked.'),
      section('Shelter & NFI items (counts), per area', ['Area', 'Sector', 'Requirement', 'On hand', 'Gap', 'Status'], itemRows, 'No shelter or NFI needs currently tracked.'),
    ],
  };
}

const REQUEST_STAGE_LABEL: Record<string, string> = {
  identified: 'Identified', recommended: 'Recommended', awaiting_approval: 'Awaiting approval', requested: 'Requested',
  approved: 'Approved', mobilising: 'Mobilising', deployed: 'Deployed', completed: 'Completed',
};
const REQUEST_STAGES_ORDER = Object.values(REQUEST_STAGE_LABEL);

function interagencyRequestsDrillDown(state: SimulationState): DrillDownContent {
  // Supply-gap ("need-*") requests are auto-generated by an ongoing stock shortage, not an
  // agency-to-agency coordination ask — kept out of the generic by-stage/by-agency breakdown and the
  // Core tile's own % on-time / oldest-overdue figures for the same reason (follow-up fix §3), and
  // shown here as their own explicit list instead.
  const generic = state.requests.filter((r) => !r.id.startsWith('need-'));
  const supply = state.requests.filter((r) => r.id.startsWith('need-'));

  // By stage (follow-up fix §4) — the real pipeline stage for every OPEN generic request, across
  // Identified through Deployed, plus Completed for ones that finished.
  const byStage = new Map<string, number>();
  const byAgency = new Map<string, { total: number; fulfilled: number }>();
  for (const r of generic) {
    const stage = REQUEST_STAGE_LABEL[r.stage ?? 'identified'] ?? 'Identified';
    byStage.set(stage, (byStage.get(stage) ?? 0) + 1);
    const agency = byAgency.get(r.agency) ?? { total: 0, fulfilled: 0 };
    agency.total++;
    if (r.fulfilled) agency.fulfilled++;
    byAgency.set(r.agency, agency);
  }

  const openGenericRows: DrillDownRow[] = generic
    .filter((r) => !r.fulfilled)
    .map((r) => {
      const waitedHr = ticksToHours(state.tick - r.createdAtTick);
      const slaHr = ticksToHours(r.slaTicks);
      const overdue = waitedHr > slaHr;
      return { cells: [r.agency, r.need, `${waitedHr.toFixed(1)}h`, `${slaHr.toFixed(1)}h`, overdue ? 'Overdue' : 'Open'], status: overdue ? 'red' : 'green' };
    });

  const openSupplyRows: DrillDownRow[] = supply
    .filter((r) => !r.fulfilled)
    .map((r) => {
      const waitedHr = ticksToHours(state.tick - r.createdAtTick);
      const slaHr = ticksToHours(r.slaTicks);
      const overdue = waitedHr > slaHr;
      return { cells: [r.agency, r.need, `${waitedHr.toFixed(1)}h`, `${slaHr.toFixed(1)}h`, overdue ? 'Overdue' : 'Open'], status: overdue ? 'red' : 'amber' };
    });

  return {
    kind: 'interagency_requests', title: 'Inter-agency Requests',
    summary: `${generic.length} inter-agency coordination requests across ${byAgency.size} agencies; ${supply.filter((r) => !r.fulfilled).length} supply requests open separately (auto-raised by an ongoing stock shortage, closed only when that shortage closes).`,
    sections: [
      section(
        'By stage', ['Stage', 'Requests'],
        REQUEST_STAGES_ORDER.filter((s) => byStage.has(s)).map((s) => ({ cells: [s, String(byStage.get(s))] })),
        'No inter-agency requests yet.',
      ),
      section('By agency', ['Agency', 'Fulfilled', 'Total'], [...byAgency.entries()].map(([a, v]) => ({ cells: [a, String(v.fulfilled), String(v.total)] })), 'No inter-agency requests yet.'),
      section('Open inter-agency requests', ['Agency', 'Need', 'Waiting', 'Response target', 'Status'], openGenericRows, 'No open inter-agency requests — none waiting.'),
      section('Supply requests open (stock shortage, not inter-agency)', ['Agency', 'Need', 'Waiting', 'Response target', 'Status'], openSupplyRows, 'No open supply-gap requests — every tracked stock sector is sufficient.'),
    ],
  };
}

const FLOOD_RAIN_PEAK_TICK = 280;

/** Flood's header has no sibling KPI tile of its own (brief §9) — this is the only drilldown the
 * header itself opens, one row per real river gauge (by basin, same per-gauge variation the header
 * card already shows), plus the open incidents/needs each basin's crossing has actually caused. */
function floodHeaderDrillDown(state: SimulationState): DrillDownContent {
  const rl = state.riverLevel;
  const gauges = state.sensors.filter((s) => s.kind === 'river');
  const rows: DrillDownRow[] = gauges.map((g) => {
    if (!rl) return { cells: [g.name, '—', '—', g.status] };
    const factor = 0.85 + (hashStr(g.id) % 30) / 100;
    const level = rl.current * factor;
    const pctOfDanger = Math.round((level / rl.dangerMark) * 100);
    return {
      cells: [g.name, `${level.toFixed(2)} m`, `${pctOfDanger}% of danger mark`, g.status === 'live' ? 'Reporting' : 'Offline'],
      status: pctOfDanger >= 140 ? 'red' : pctOfDanger >= 100 ? 'amber' : 'green',
    };
  });
  const ticksToRainPeak = Math.max(0, FLOOD_RAIN_PEAK_TICK + 50 - state.tick);
  const hoursToPeak = state.tick < FLOOD_RAIN_PEAK_TICK + 50 ? Math.round(ticksToHours(ticksToRainPeak)) : 0;
  return {
    kind: 'flood_header', title: 'River Level vs Danger Mark',
    summary: `${gauges.length} basin gauges tracked — Siang, Lohit, Subansiri and Dibang. ${hoursToPeak > 0 ? `Rain expected to peak in ${hoursToPeak}h.` : 'Past expected rainfall peak.'}`,
    sections: [
      section('Every basin gauge', ['Gauge (basin)', 'Level', '% of danger mark', 'Sensor status'], rows, 'No river gauges tracked for this scenario.'),
    ],
  };
}

// =================================================================================================
// SHARED VILLAGE / ROAD DRILL-DOWNS (flood, cyclone, landslide reuse these shapes)
// =================================================================================================

function villagesAwaitingRescueDrillDown(state: SimulationState, kind: string): DrillDownContent {
  const rows: DrillDownRow[] = state.villages
    .filter((v) => v.kind === 'village' || v.kind === 'town')
    .map((v) => {
      const strandedCount = Math.max(0, v.population - v.evacuated - v.rescued);
      const stranded = v.cutOff || v.missing > 0 || strandedCount > 0;
      const status: TileStatus = !stranded ? 'green' : v.cutOff ? 'red' : 'amber';
      // Assigned team/ETA (brief §6): the NDRF team tasked against whichever incident covers this
      // village, if any — `v.etaHrs` (computed once per village from its own access-road state) is
      // the real ETA either way, so "Unassigned" never also means "no ETA available".
      const incident = state.incidents.find((i) => i.villages.some((vl) => vl.id === v.id));
      const team = incident ? state.ndrfTeams.find((t) => t.assignedIncidentId === incident.id) : undefined;
      return {
        cells: [
          v.name, v.population.toLocaleString('en-IN'), v.evacuated.toLocaleString('en-IN'), v.rescued.toLocaleString('en-IN'),
          v.cutOff ? 'Cut off' : stranded ? 'Stranded' : 'Clear',
          team ? team.battalion : stranded ? 'Unassigned' : '—',
          stranded ? `${v.etaHrs.toFixed(1)}h` : '—',
        ],
        status,
      };
    })
    .sort((a, b) => (a.status === b.status ? 0 : a.status === 'red' ? -1 : 1));
  return {
    kind, title: 'Villages Awaiting Rescue',
    summary: 'Population is shown here only — the tile itself counts villages/sites, never people.',
    sections: [section('Every village', ['Village', 'Population', 'Evacuated', 'Rescued', 'Status', 'Assigned team', 'ETA'], rows, 'No villages tracked for this scenario.')],
  };
}

function routesDrillDown(state: SimulationState, kind: string, title: string): DrillDownContent {
  const notOpen = state.roads.filter((r) => r.status !== 'open');
  const rows: DrillDownRow[] = notOpen.map((r) => ({
    cells: [
      r.name, r.status, roadClearanceCause(state.hazard, r.id),
      `${roadClearanceHoursRemaining(state, r)}h`, roadClearanceCrew(r.id), roadAlternateName(state, r),
    ],
    status: r.status === 'blocked' ? 'red' : 'amber',
  }));
  return {
    kind, title,
    summary: `${notOpen.length} of ${state.roads.length} road/bridge sections not open, each with its own cause and ETA.`,
    sections: [section('Every blocked or damaged section', ['Section', 'Status', 'Cause', 'ETA to reopen', 'Clearance crew', 'Alternate route'], rows, 'All road and bridge sections are currently open.')],
  };
}

function rescueAssetsDrillDown(state: SimulationState): DrillDownContent {
  const relevant = state.assets.filter((a) => rescueAssetKind(a.category, a.name) !== undefined);
  const rows: DrillDownRow[] = relevant.map((a) => ({
    cells: [a.name, a.category, a.status, a.owner],
    status: a.status === 'Available' ? 'green' : a.status === 'Under repair' ? 'red' : 'amber',
  }));
  return {
    kind: 'rescue_assets_ready', title: 'Response Capacity (Asset Readiness)',
    summary: `${relevant.length} boats/helicopters/vehicles tracked — of ${state.assets.length} total tracked assets (the rest are engineering, medical and specialist categories, shown in full on the Resources & Assets "All assets" panel). NDRF teams are counted separately, by battalion, on the NDRF module.`,
    sections: [section('Every rescue asset', ['Asset', 'Category', 'Status', 'Owner'], rows, 'No rescue assets tracked for this scenario.')],
  };
}

// =================================================================================================
// CYCLONE-SPECIFIC
// =================================================================================================

function surgeZoneEvacuationDrillDown(state: SimulationState): DrillDownContent {
  // Grouped by taluka (district is the real, honestly-labelled proxy this fixture has — see
  // `nearestDistrictName` in hazardTiles.ts) rather than by individual village, per the follow-up
  // brief's explicit "by taluka" ask.
  const byTaluka = new Map<string, { vulnerable: number; evacuated: number }>();
  for (const v of state.villages.filter((x) => x.vulnerable > 0)) {
    const taluka = nearestDistrictName(state, v.pos);
    const agg = byTaluka.get(taluka) ?? { vulnerable: 0, evacuated: 0 };
    agg.vulnerable += v.vulnerable;
    agg.evacuated += Math.min(v.vulnerable, v.evacuated);
    byTaluka.set(taluka, agg);
  }
  const rows: DrillDownRow[] = [...byTaluka.entries()].map(([taluka, agg]) => {
    const pct = agg.vulnerable > 0 ? Math.round((100 * agg.evacuated) / agg.vulnerable) : 0;
    return { cells: [taluka, agg.vulnerable.toLocaleString('en-IN'), agg.evacuated.toLocaleString('en-IN'), `${pct}%`], status: pct >= 80 ? 'green' : pct >= 50 ? 'amber' : 'red' };
  });
  return {
    kind: 'surge_zone_evacuation', title: 'Coastal Villages Evacuated vs Plan', summary: 'Vulnerable coastal population evacuated, by taluka (district).',
    sections: [section('Every taluka', ['Taluka', 'Vulnerable', 'Evacuated', '% evacuated'], rows, 'No vulnerable coastal population tracked.')],
  };
}

function fishingBoatsDrillDown(state: SimulationState): DrillDownContent {
  const boats = state.fishingBoats ?? { atSea: 0, returned: 0, totalRegistered: 0 };
  return {
    kind: 'fishing_boats_at_sea', title: 'Fishing Boats & Fishermen Accounted For',
    summary: `${boats.returned} of ${boats.totalRegistered} registered boats accounted for ashore; any still at sea are tasked to Coast Guard/Navy search-and-rescue.`,
    sections: [section('Fleet status', ['Measure', 'Count'], [
      { cells: ['Registered fleet', String(boats.totalRegistered)] },
      { cells: ['Returned to harbour', String(boats.returned)], status: 'green' },
      { cells: ['Still at sea — Coast Guard/Navy SAR tasked', String(boats.atSea)], status: boats.atSea > 0 ? 'red' : 'green' },
    ], 'No registered fishing fleet for this scenario.')],
  };
}

function portsSecuredDrillDown(state: SimulationState): DrillDownContent {
  const ports = state.ports ?? [];
  const airstrips = state.infraPoints.filter((p) => p.kind === 'airstrip');
  const rows: DrillDownRow[] = [
    ...ports.map((p) => ({ cells: [p.name, p.kind, p.secured ? 'Secured' : 'Not yet secured'], status: (p.secured ? 'green' : 'red') as TileStatus })),
    ...airstrips.map((p) => ({ cells: [p.name, 'airstrip', p.status === 'open' ? 'Secured' : 'Not yet secured'], status: (p.status === 'open' ? 'green' : 'red') as TileStatus })),
  ];
  return {
    kind: 'ports_secured', title: 'Ports & Airstrips Secured', summary: 'Secured once sustained wind crosses the severe-storm threshold.',
    sections: [section('Every port / airstrip', ['Site', 'Kind', 'Status'], rows, 'No ports or airstrips tracked for this scenario.')],
  };
}

function powerRestoredDrillDown(state: SimulationState): DrillDownContent {
  const rows: DrillDownRow[] = state.utilities.map((u) => ({
    cells: [u.district, `${Math.round(u.restoredShare)}%`],
    status: u.restoredShare >= 90 ? 'green' : u.restoredShare >= 50 ? 'amber' : 'red',
  }));
  return {
    kind: 'power_restored', title: 'Power Restoration (Feeders/Substations)', summary: 'Restoration plan: 50% by 24h, 90% by 72h after landfall.',
    sections: [section('By district (feeders/substations)', ['District', '% restored'], rows, 'No utility districts tracked for this scenario.')],
  };
}

function telecomRestoredDrillDown(state: SimulationState): DrillDownContent {
  const rows: DrillDownRow[] = state.utilities.map((u) => {
    const pct = Math.min(100, Math.max(0, Math.round(u.restoredShare) + (hashStr(`${u.district}:telecom`) % 11) - 5));
    return { cells: [u.district, `${pct}%`], status: (pct >= 90 ? 'green' : pct >= 50 ? 'amber' : 'red') as TileStatus };
  });
  return {
    kind: 'telecom_restored', title: 'Telecom Towers Restored', summary: 'Restoration plan: 50% by 24h, 90% by 72h after landfall.',
    sections: [section('By district (telecom towers)', ['District', '% restored'], rows, 'No utility districts tracked for this scenario.')],
  };
}

function portsAirstripsReopenedDrillDown(state: SimulationState): DrillDownContent {
  const ports = state.ports ?? [];
  const airstrips = state.infraPoints.filter((p) => p.kind === 'airstrip');
  const rows: DrillDownRow[] = [
    ...ports.map((p) => ({ cells: [p.name, p.kind, p.secured ? 'Reopened' : 'Closed'], status: (p.secured ? 'green' : 'red') as TileStatus })),
    ...airstrips.map((p) => ({ cells: [p.name, 'airstrip', p.status === 'open' ? 'Reopened' : 'Closed'], status: (p.status === 'open' ? 'green' : 'red') as TileStatus })),
  ];
  return {
    kind: 'ports_airstrips_reopened', title: 'Ports & Airstrips Reopened', summary: 'Reopens to traffic once secured and inspected.',
    sections: [section('Every port / airstrip', ['Site', 'Kind', 'Status'], rows, 'No ports or airstrips tracked for this scenario.')],
  };
}

// =================================================================================================
// LANDSLIDE-SPECIFIC
// =================================================================================================

function activeAlertsDrillDown(state: SimulationState): DrillDownContent {
  const alerts = state.landslideAlerts ?? [];
  const rows: DrillDownRow[] = alerts.map((a) => ({
    cells: [a.district, a.level, `${a.radiusKm} km radius`, a.actionTaken],
    status: a.level === 'danger' ? 'red' : a.level === 'warning' ? 'amber' : 'green',
  }));
  return {
    kind: 'active_landslide_alerts', title: 'Active Landslide Alerts', summary: `${alerts.length} active alert zone${alerts.length === 1 ? '' : 's'}.`,
    sections: [section('Every alert zone', ['District', 'Level', 'Radius', 'Action taken'], rows, 'No active landslide alert zones at this time.')],
  };
}

function settlementsAtRiskDrillDown(state: SimulationState): DrillDownContent {
  const alerts = state.landslideAlerts ?? [];
  const haversine = (a: readonly [number, number], b: readonly [number, number]) => {
    const R = 6371;
    const dLat = ((b[0] - a[0]) * Math.PI) / 180;
    const dLng = ((b[1] - a[1]) * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const atRisk = state.villages.filter((v) => alerts.some((a) => haversine(v.pos, a.center) <= a.radiusKm));
  const rows: DrillDownRow[] = atRisk.map((v) => {
    const alert = alerts.find((a) => haversine(v.pos, a.center) <= a.radiusKm)!;
    return { cells: [v.name, alert.district, alert.level, v.population.toLocaleString('en-IN')], status: alert.level === 'danger' ? 'red' : 'amber' };
  });
  return {
    kind: 'settlements_at_risk', title: 'Settlements at Risk', summary: `${atRisk.length} settlement${atRisk.length === 1 ? '' : 's'} inside an active alert zone.`,
    sections: [section('Every settlement inside an alert zone', ['Settlement', 'Alert district', 'Level', 'Population'], rows, 'No settlements currently inside an alert zone.')],
  };
}

function criticalInfraAtRiskDrillDown(state: SimulationState): DrillDownContent {
  const alerts = state.landslideAlerts ?? [];
  const haversine = (a: readonly [number, number], b: readonly [number, number]) => {
    const R = 6371;
    const dLat = ((b[0] - a[0]) * Math.PI) / 180;
    const dLng = ((b[1] - a[1]) * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const roadsAtRisk = state.roads.filter((r) => alerts.some((a) => haversine(r.path[0], a.center) <= a.radiusKm));
  const hospitalsAtRisk = state.hospitals.filter((h) => alerts.some((a) => haversine(h.pos, a.center) <= a.radiusKm));
  const rows: DrillDownRow[] = [
    ...roadsAtRisk.map((r) => ({ cells: [r.name, r.kind, r.status] })),
    ...hospitalsAtRisk.map((h) => ({ cells: [h.name, 'hospital', 'in alert zone'] })),
  ];
  return {
    kind: 'critical_infrastructure_at_risk', title: 'Critical Infrastructure at Risk', summary: `${roadsAtRisk.length} road/bridge sections and ${hospitalsAtRisk.length} hospitals inside an active alert zone.`,
    sections: [section('Every item at risk', ['Name', 'Kind', 'Status'], rows, 'No critical infrastructure currently inside an alert zone.')],
  };
}

function searchSitesClearedDrillDown(state: SimulationState): DrillDownContent {
  const sites = state.incidents.filter((i) => i.type === 'trapped_people' || i.type === 'inaccessible_village');
  const rows: DrillDownRow[] = sites.map((i) => ({
    cells: [i.location.placeName, i.typeLabel, i.status, i.reportingAgency],
    status: i.status === 'closed' ? 'green' : 'amber',
  }));
  return {
    kind: 'search_sites_cleared', title: 'Search Sites Cleared', summary: `${sites.filter((s) => s.status === 'closed').length} of ${sites.length} slide sites cleared.`,
    sections: [section('Every slide site', ['Site', 'Type', 'Status', 'Reporting agency'], rows, 'No slide sites reported for this scenario.')],
  };
}

// =================================================================================================
// SEISMIC-SPECIFIC
// =================================================================================================

function searchRescueSitesDrillDown(state: SimulationState): DrillDownContent {
  const sites = state.incidents.filter((i) => i.type === 'structure_collapse' || i.type === 'trapped_under_debris');
  const rows: DrillDownRow[] = sites.map((i) => {
    const team = state.ndrfTeams.find((t) => t.assignedIncidentId === i.id);
    return { cells: [i.location.placeName, i.typeLabel, i.status, team ? team.battalion : 'Unassigned'], status: i.status === 'closed' ? 'green' : team ? 'amber' : 'red' };
  });
  return {
    kind: 'search_rescue_sites', title: 'Search & Rescue Sites', summary: `${sites.filter((s) => s.status === 'closed').length} of ${sites.length} sites cleared.`,
    sections: [section('Every site', ['Site', 'Type', 'Status', 'Team assigned'], rows, 'No search & rescue sites reported for this scenario.')],
  };
}

function buildingsDamagedDrillDown(state: SimulationState): DrillDownContent {
  const assessed = state.structuresAssessed ?? { total: 0, assessed: 0 };
  const rows: DrillDownRow[] = state.districts.map((d) => {
    const share = state.districts.length > 0 ? assessed.assessed / state.districts.length : 0;
    const collapsedFrac = 0.04 + (hashStr(`${d.name}:collapsed`) % 100) / 2000;
    const severeFrac = 0.1 + (hashStr(`${d.name}:severe`) % 100) / 1000;
    const collapsed = Math.round(share * collapsedFrac);
    const severe = Math.round(share * severeFrac);
    const partial = Math.max(0, Math.round(share) - collapsed - severe);
    return { cells: [d.name, String(collapsed), String(severe), String(partial)], status: collapsed > 0 ? 'red' : severe > 0 ? 'amber' : 'green' };
  });
  return {
    kind: 'buildings_damaged', title: 'Buildings Damaged', summary: `${assessed.assessed} of ${assessed.total} structures assessed so far, by district.`,
    sections: [section('By district', ['District', 'Collapsed', 'Severe', 'Partial'], rows, 'No districts tracked for this scenario.')],
  };
}

function infrastructureLifelinesDrillDown(state: SimulationState): DrillDownContent {
  const bridges = state.roads.filter((r) => r.kind === 'bridge');
  const roadsOnly = state.roads.filter((r) => r.kind === 'road');
  const airstrips = state.infraPoints.filter((p) => p.kind === 'airstrip');
  const avgUtilRestored = state.utilities.length > 0 ? Math.round(state.utilities.reduce((s, u) => s + u.restoredShare, 0) / state.utilities.length) : 100;
  const groups: { name: string; working: number; total: number }[] = [
    { name: 'Roads', working: roadsOnly.filter((r) => r.status === 'open').length, total: roadsOnly.length },
    { name: 'Bridges', working: bridges.filter((r) => r.status === 'open').length, total: bridges.length },
    { name: 'Power', working: avgUtilRestored, total: 100 },
    { name: 'Water', working: avgUtilRestored, total: 100 },
    { name: 'Telecom', working: avgUtilRestored, total: 100 },
    { name: 'Airstrips', working: airstrips.filter((p) => p.status === 'open').length, total: airstrips.length },
  ].filter((g) => g.total > 0);
  const rows: DrillDownRow[] = groups.map((g) => {
    const ratio = g.total > 0 ? g.working / g.total : 1;
    return { cells: [g.name, `${g.working}/${g.total}`], status: ratio < 0.5 ? 'red' : ratio < 0.9 ? 'amber' : 'green' };
  });
  return {
    kind: 'infrastructure_lifelines', title: 'Infrastructure & Lifelines', summary: 'Every tracked lifeline category, working vs total.',
    sections: [section('Every lifeline', ['Lifeline', 'Working / total'], rows, 'No lifeline data tracked for this scenario.')],
  };
}

function medicalCapacityDrillDown(state: SimulationState): DrillDownContent {
  const collapsedFrac = 0.04 + (hashStr('collapsed') % 100) / 2000;
  const rows: DrillDownRow[] = state.hospitals.map((h) => {
    const functioning = hashStr(h.id) % 100 >= Math.round(collapsedFrac * 100);
    return { cells: [h.name, functioning ? 'Functioning' : 'Non-functional'], status: functioning ? 'green' : 'red' };
  });
  const patientsWaiting = state.assistanceRequests.filter((r) => r.assistanceType === 'medical_team' && r.status !== 'completed' && r.status !== 'rejected' && r.status !== 'unavailable');
  const waitingRows: DrillDownRow[] = patientsWaiting.map((r) => ({ cells: [r.requestingAgency, r.reason, `${ticksToHours(state.tick - r.requestedAtTick).toFixed(1)}h`] }));
  return {
    kind: 'medical_capacity', title: 'Medical Capacity', summary: `${rows.filter((r) => r.status === 'green').length}/${state.hospitals.length} hospitals functioning.`,
    sections: [
      section('Every hospital', ['Hospital', 'Status'], rows, 'No hospitals tracked for this scenario.'),
      section('Patients awaiting medical transport', ['Requesting agency', 'Reason', 'Waiting'], waitingRows, 'No patients currently awaiting medical transport.'),
    ],
  };
}

// =================================================================================================

const DRILL_DOWN_FNS: Record<string, (state: SimulationState) => DrillDownContent> = {
  flood_header: floodHeaderDrillDown,
  emergency_calls: emergencyCallsDrillDown,
  avg_response_time: avgResponseTimeDrillDown,
  shelter_occupancy: shelterOccupancyDrillDown,
  relief_supplies_cover: reliefSuppliesCoverDrillDown,
  interagency_requests: interagencyRequestsDrillDown,

  villages_awaiting_rescue: (s) => villagesAwaitingRescueDrillDown(s, 'villages_awaiting_rescue'),
  coastal_villages_awaiting_rescue: (s) => villagesAwaitingRescueDrillDown(s, 'coastal_villages_awaiting_rescue'),
  routes_open: (s) => routesDrillDown(s, 'routes_open', 'Routes Open'),
  road_clearance: (s) => routesDrillDown(s, 'road_clearance', 'Road Clearance (NH & Coastal Roads)'),
  key_corridors_open: (s) => routesDrillDown(s, 'key_corridors_open', 'Key Corridors Open'),
  rescue_assets_ready: rescueAssetsDrillDown,

  surge_zone_evacuation: surgeZoneEvacuationDrillDown,
  fishing_boats_at_sea: fishingBoatsDrillDown,
  ports_secured: portsSecuredDrillDown,
  power_restored: powerRestoredDrillDown,
  telecom_restored: telecomRestoredDrillDown,
  ports_airstrips_reopened: portsAirstripsReopenedDrillDown,

  soil_moisture_saturation: (s) => ({
    kind: 'soil_moisture_saturation', title: 'Soil Moisture Saturation',
    summary: `Last 24h rainfall ${s.rainfall?.last24hMm ?? 0}mm, last 72h ${s.rainfall?.last72hMm ?? 0}mm against an alert level of ${s.rainfall?.alertLevelMm ?? 0}mm.`,
    sections: [section('Rainfall readings', ['Window', 'Rainfall'], [
      { cells: ['Last 24h', `${s.rainfall?.last24hMm ?? 0} mm`] },
      { cells: ['Last 72h', `${s.rainfall?.last72hMm ?? 0} mm`] },
      { cells: ['Alert level (72h)', `${s.rainfall?.alertLevelMm ?? 0} mm`] },
    ], 'No rainfall data for this scenario.')],
  }),
  active_landslide_alerts: activeAlertsDrillDown,
  settlements_at_risk: settlementsAtRiskDrillDown,
  critical_infrastructure_at_risk: criticalInfraAtRiskDrillDown,
  search_sites_cleared: searchSitesClearedDrillDown,

  search_rescue_sites: searchRescueSitesDrillDown,
  buildings_damaged: buildingsDamagedDrillDown,
  infrastructure_lifelines: infrastructureLifelinesDrillDown,
  medical_capacity: medicalCapacityDrillDown,
  aftershock_outlook: (s) => {
    const o = aftershockOutlook(s);
    return {
      kind: 'aftershock_outlook', title: 'Aftershock Outlook',
      summary: o
        ? `Chance of at least one M${o.minMagnitude}+ aftershock: ${pct(o.windows[0].probability)}% in the next 24h, ${pct(o.windows[1].probability)}% in the next 72h (generic Reasenberg–Jones model, from the M${o.mainMagnitude.toFixed(1)} main shock ${o.daysSinceMainShock.toFixed(1)} days ago).`
        : 'No main shock recorded yet.',
      sections: [section('Forecast windows', ['Window', 'Expected M5+ events', 'Chance of at least one'],
        (o?.windows ?? []).map((w) => ({ cells: [`Next ${w.hours}h`, w.expected.toFixed(2), `${pct(w.probability)}%`] })),
        'No main shock recorded yet.')],
    };
  },
  quake_rain_slope: (s) => {
    const r = quakeRainSlopeRisk(s);
    return {
      kind: 'quake_rain_slope', title: 'Landslide Risk — Quake + Rain',
      summary: r
        ? `Risk ${r.level.toUpperCase()}: 72h rainfall ${r.rain72hMm}mm vs a ${r.effectiveAlertMm}mm alert level (normally ${r.normalAlertMm}mm${r.weakened ? `, lowered ${r.reductionPct}% because slopes are shaken` : ''}).`
        : 'No rainfall data for this scenario.',
      sections: [section('Rainfall vs alert level', ['Measure', 'Value'], r ? [
        { cells: ['Last 24h rainfall', `${r.rain24hMm} mm`] },
        { cells: ['Last 72h rainfall', `${r.rain72hMm} mm`] },
        { cells: ['Normal alert level (72h)', `${r.normalAlertMm} mm`] },
        { cells: ['Quake-lowered alert level (72h)', `${r.effectiveAlertMm} mm`] },
        { cells: ['Share of alert level reached', `${Math.round(r.ratio * 100)}%`] },
      ] : [], 'No rainfall data for this scenario.'),
      section('Slopes nearest the epicentre', ['District'], (r?.districts ?? []).map((d) => ({ cells: [d] })), 'No districts listed.')],
    };
  },
};

/** Every tile's drill-down, dispatched by its own `drillDownKind` — always real sections computed
 * from `state`, never a placeholder; every section states an explicit empty-text line instead of
 * ever rendering a table with zero rows (brief Stage 3). */
export function deriveDrillDown(state: SimulationState, kind: string): DrillDownContent | undefined {
  const fn = DRILL_DOWN_FNS[kind];
  return fn ? fn(state) : undefined;
}
