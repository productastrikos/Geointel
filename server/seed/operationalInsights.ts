import type { HazardMode, ScenarioData } from '@shared';

export interface InsightRowSpec {
  kind: string;
  title: string;
  district?: string;
  status: string;
  severity?: 'low' | 'medium' | 'high' | 'critical';
  reportingAgency: string;
  pos?: [number, number];
  fields: Record<string, string | number>;
}

const hazardLabel: Record<HazardMode, string> = { cyclone: 'Cyclone', flood: 'Flood', landslide: 'Landslide', seismic: 'Earthquake' };

/** Sim epoch: Jan 1 2026 00:00 UTC — same constant as `src/lib/format.ts` and `simulation/rules.ts`. */
const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

/** "Current" reference day for each hazard's Peak response phase, in days from SIM_EPOCH.
 * Chosen to match the realistic disaster-response timeline so seed timestamps read naturally
 * relative to the header clock (e.g. "D+16 1200 IST" for a call two days before current D+18). */
const HAZARD_REF_DAY: Record<HazardMode, number> = {
  flood: 18,
  cyclone: 5,
  landslide: 12,
  seismic: 8,
};

function isoDaysAgo(hazard: HazardMode, days: number): string {
  return new Date(SIM_EPOCH_MS + (HAZARD_REF_DAY[hazard] - days) * 86_400_000).toISOString();
}

function isoHoursAhead(hazard: HazardMode, hours: number): string {
  return new Date(SIM_EPOCH_MS + HAZARD_REF_DAY[hazard] * 86_400_000 + hours * 3_600_000).toISOString();
}

/** Derives the 10 table-KPI row sets from the richer per-scenario fixture data already authored (districts, settlements, gaps, stock, convoys, roads, incidents, training) — real place names, not invented ones. */
export function buildOperationalInsights(hazard: HazardMode, data: Omit<ScenarioData, 'kpis'>): InsightRowSpec[] {
  const rows: InsightRowSpec[] = [];

  // Critical zones — the most severe districts.
  for (const d of data.districts.filter((x) => x.severity === 'critical' || x.severity === 'high').slice(0, 5)) {
    rows.push({
      kind: 'critical_zone', title: d.name, district: d.name, status: d.severity === 'critical' ? 'Critical' : 'High', severity: d.severity,
      reportingAgency: 'NRSC–ISRO Bhuvan / NDEM', pos: d.center,
      fields: { Zone: d.name, District: d.name, Hazard: hazardLabel[hazard], 'Population at risk': d.populationAffected, Status: d.severity, 'Last assessed': isoDaysAgo(hazard, 1).slice(0, 10) },
    });
  }

  // Unassessed locations — settlements/cutoff villages not otherwise flagged.
  const unassessed = [...data.settlements.filter((s) => s.kind === 'village'), ...data.cutoffVillages.map((c) => ({ name: c.name, pos: c.pos }))].slice(0, 4);
  for (const v of unassessed) {
    rows.push({
      kind: 'unassessed_location', title: v.name, district: data.districts[0]?.name, status: 'Pending assessment',
      reportingAgency: 'DDMA / DEOC', pos: v.pos,
      fields: { Location: v.name, District: data.districts[0]?.name ?? '—', 'Reporting agency': 'DDMA / DEOC', Status: 'Pending assessment' },
    });
  }

  // Missing persons — synthesized cases anchored to real settlement/district names.
  const casePool = data.settlements.slice(0, 5);
  casePool.forEach((s, i) => {
    rows.push({
      kind: 'missing_person', title: `MP-${hazard.slice(0, 2).toUpperCase()}-${1000 + i}`, district: data.districts[i % data.districts.length]?.name,
      status: i === 0 ? 'Located' : 'Open', severity: i === 0 ? 'low' : 'high', reportingAgency: 'Police Department', pos: s.pos,
      fields: { 'Case ID': `MP-${hazard.slice(0, 2).toUpperCase()}-${1000 + i}`, 'Last seen place': s.name, 'Reported by': 'District EOC', Status: i === 0 ? 'Located' : 'Open' },
    });
  });

  // Resource shortages — from the stock panel's danger/warning items.
  for (const s of data.stock.filter((x) => x.tone === 'danger' || x.tone === 'warning')) {
    const available = Math.round((s.pct / 100) * 1000);
    const required = 1000;
    rows.push({
      kind: 'resource_shortage', title: s.name, district: data.districts[0]?.name, status: s.tone === 'danger' ? 'Critical shortage' : 'Low stock', severity: s.tone === 'danger' ? 'critical' : 'medium',
      reportingAgency: 'District Relief Requirement Reports',
      fields: { Item: s.name, District: data.districts[0]?.name ?? '—', Required: required, Available: available, Gap: required - available, 'ETA of replenishment': `${s.hoursLeft}h`, 'Requesting agency': 'District Administration' },
    });
  }

  // Pending rescue missions — from cut-off villages awaiting access.
  data.cutoffVillages.forEach((v, i) => {
    rows.push({
      kind: 'pending_rescue_mission', title: `RM-${1000 + i}`, district: data.districts[0]?.name, status: 'Assigned', severity: v.etaHrs > 3 ? 'high' : 'medium',
      reportingAgency: 'NDRF / DEOC Mission Register', pos: v.pos,
      fields: { 'Mission ID': `RM-${1000 + i}`, Location: v.name, Priority: v.etaHrs > 3 ? 'High' : 'Medium', 'Requested at': isoDaysAgo(hazard, 0), 'Assigned team': data.ndrfTeams[i % Math.max(1, data.ndrfTeams.length)]?.battalion ?? '—', ETA: `${v.etaHrs}h`, Status: 'Assigned' },
    });
  });

  // Pending deliveries — from convoys in transit.
  data.convoys.forEach((c, i) => {
    rows.push({
      kind: 'pending_delivery', title: `DEL-${2000 + i}`, district: data.districts[0]?.name, status: 'In transit', severity: 'medium',
      reportingAgency: 'Logistics Dispatch & Delivery Records', pos: c.pos,
      fields: { 'Delivery ID': `DEL-${2000 + i}`, Item: c.load, Quantity: '—', From: c.origin, To: c.destination, 'Dispatched at': isoDaysAgo(hazard, 0.3), ETA: c.eta, Status: 'In transit' },
    });
  });

  // Blocked routes — from roads + supply routes marked blocked.
  const blocked = [
    ...data.roads.filter((r) => r.status === 'blocked').map((r) => ({ name: r.name })),
    ...data.supplyRoutes.filter((r) => r.status === 'blocked').map((r) => ({ name: r.name })),
  ];
  blocked.forEach((r, i) => {
    rows.push({
      kind: 'blocked_route', title: r.name, district: data.districts[0]?.name, status: 'Blocked', severity: 'high',
      reportingAgency: 'District Administration / PWD / BRO',
      fields: { Route: r.name, Cause: hazard === 'landslide' ? 'Debris / slope failure' : hazard === 'flood' ? 'Submerged roadway' : hazard === 'seismic' ? 'Structural damage' : 'Storm debris', 'Reported by': 'PWD field team', 'Estimated clearance': `${6 + i * 6}h`, 'Alternate route': data.supplyRoutes.find((sr) => sr.alternatePath)?.name ?? 'None identified' },
    });
  });

  // Unmet relief requirements — from relief-progress gap districts.
  data.reliefProgress.filter((r) => r.gapSeverity === 'high' || r.gapSeverity === 'critical').forEach((r, i) => {
    rows.push({
      kind: 'unmet_requirement', title: `REQ-${3000 + i}`, district: r.district, status: 'Open', severity: r.gapSeverity,
      reportingAgency: 'District Needs Assessment Reports',
      fields: { 'Request ID': `REQ-${3000 + i}`, Village: r.district, Need: 'Food, water and shelter materials', 'Requested at': isoDaysAgo(hazard, 2), 'Age (days)': 2, Status: 'Open' },
    });
  });

  // Unresolved incidents — recent incident feed items marked open.
  data.incidents.slice(0, 4).forEach((inc, i) => {
    rows.push({
      kind: 'unresolved_incident', title: inc.text.slice(0, 48), district: data.districts[0]?.name, status: 'Open', severity: i === 0 ? 'high' : 'medium',
      reportingAgency: 'Incident Management Register',
      fields: { 'Incident ID': inc.id, Location: inc.location, 'Reported at': inc.time, Severity: i === 0 ? 'High' : 'Medium', Status: 'Open' },
    });
  });

  // Outstanding recommendations — from training items linked to gaps.
  for (const t of data.training) {
    const gap = data.gaps.find((g) => g.id === t.gapId);
    rows.push({
      kind: 'outstanding_recommendation', title: t.recommendation.slice(0, 60), district: data.districts[0]?.name, status: 'Outstanding', severity: gap?.severity ?? 'medium',
      reportingAgency: 'After-Action Review Reports', pos: gap?.pos,
      fields: { Recommendation: t.recommendation, 'Linked gap': gap?.title ?? '—', Owner: t.kind, 'Due date': isoHoursAhead(hazard, 30 * 24).slice(0, 10), Status: 'Outstanding' },
    });
  }

  return rows;
}
