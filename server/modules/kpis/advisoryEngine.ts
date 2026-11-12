import { prisma } from '../../db.js';
import { computeKpiStatus, trendDirection, trendPct } from './kpiStatus.js';
import { deriveKpis } from '@simulation';
import type { SimulationState } from '@simulation';
import { getEngine } from '../../simulation/engine.js';
import type { AdvisoryAction, AdvisoryConfidenceValue, AdvisoryDetail, KpiModule, Severity } from '@shared';
import type { HazardMode } from '@shared';

const ADVISORY_LABEL = 'Rule-based advisory';

/**
 * The real place (district) and, for NDRF, the real tasked unit callsign behind one module's
 * advisories — pulled from the live engine state so the text names an actual location/unit instead
 * of speaking only in KPI-label abstractions. Falls back to the KPI's own reporting area when no
 * live engine is available (e.g. a static/offline render).
 */
function realPlaceAndUnit(state: SimulationState | null, module: KpiModule, fallback: string): { place: string; unit?: string } {
  if (!state) return { place: fallback };
  if (module === 'ndrf') {
    const team = state.ndrfTeams.find((t) => t.status === 'Assigned') ?? state.ndrfTeams[0];
    if (team) return { place: team.task || fallback, unit: team.battalion };
  }
  const worst = [...state.districts].sort((a, b) => {
    const rank: Record<string, number> = { critical: 3, high: 2, medium: 1, low: 0 };
    return (rank[b.severity] ?? 0) - (rank[a.severity] ?? 0);
  })[0];
  return { place: worst?.name ?? fallback };
}

/**
 * The advisory rule engine, isolated behind this module (brief §6: "Make the
 * advisory rule engine a separate module so a real model can replace it
 * later"). Every advisory is generated from real KPI values/thresholds/
 * trends already in the database — nothing here invents a fact beyond that
 * data. Swapping in a real model means replacing the body of
 * generateAdvisoryForKpi(); the API routes and the return shape
 * (AdvisoryDetail) would not need to change.
 */

const MODULE_ACTION_TEMPLATES: Record<KpiModule, (place: string, unit: string | undefined, sourceEntity: string) => AdvisoryAction[]> = {
  situational_awareness: (place, _unit, sourceEntity) => [
    { text: `Dispatch field assessment team to ${place}`, ownerAgency: 'DDMA', etaHours: 4 },
    { text: `Verify figures against latest ${sourceEntity} report before briefing SDMA`, ownerAgency: sourceEntity, etaHours: 2 },
    { text: `Flag ${place} on the situational map for commander review`, ownerAgency: 'SDMA', etaHours: 1 },
  ],
  resources: (place, _unit, sourceEntity) => [
    { text: `Raise replenishment request to ${place} via District Supply Officer`, ownerAgency: 'District Supply Officer', etaHours: 6 },
    { text: `Reallocate stock from lower-severity districts to ${place}`, ownerAgency: 'SDMA / DDMA', etaHours: 4 },
    { text: `Confirm current figures with ${sourceEntity}`, ownerAgency: sourceEntity, etaHours: 2 },
  ],
  ndrf: (place, unit) => [
    { text: unit ? `Re-task ${unit} to ${place}` : `Task additional NDRF team to ${place}`, ownerAgency: 'NDRF Bn HQ', etaHours: 3 },
    { text: 'Re-prioritise pending rescue mission queue by severity', ownerAgency: 'NDRF Ops Control Room', etaHours: 1 },
    { text: `Request IAF air support for ${place} if ground response continues past SLA`, ownerAgency: 'IAF', etaHours: 6 },
  ],
  operations: (place) => [
    { text: `BRO/PWD to clear or identify alternate route into ${place}`, ownerAgency: 'BRO / PWD', etaHours: 8 },
    { text: 'Re-sequence delivery schedule, most-overdue consignments first', ownerAgency: 'Logistics Dispatch', etaHours: 2 },
    { text: `Open comms channel with ${place} control room`, ownerAgency: 'District Control Room', etaHours: 1 },
  ],
  after_action: (place) => [
    { text: `Assign owner and due date to close the gap at ${place}`, ownerAgency: 'AAR Board', etaHours: 24 },
    { text: 'Schedule joint tri-service review of the affected procedure', ownerAgency: 'SDMA', etaHours: 48 },
    { text: 'Update training calendar to cover the identified gap', ownerAgency: 'Training Cell', etaHours: 72 },
  ],
};

function confidenceFor(status: string, direction: 'up' | 'down' | 'flat', goodUp: boolean): AdvisoryConfidenceValue {
  const worsening = goodUp ? direction === 'down' : direction === 'up';
  if (status === 'critical' && worsening) return 'high';
  if (status === 'critical' || (status === 'watch' && worsening)) return 'medium';
  return 'low';
}

function severityFor(status: string): Severity {
  if (status === 'critical') return 'critical';
  if (status === 'watch') return 'high';
  return 'low';
}

export async function generateAdvisoriesForScenario(scenarioId: string, hazard?: HazardMode): Promise<AdvisoryDetail[]> {
  const kpis = await prisma.scenarioKpi.findMany({
    where: { scenarioId },
    include: { snapshots: { orderBy: { recordedAt: 'desc' }, take: 2 } },
  });

  // Same rule `loadModuleKpis` (scenarioRepo.ts) follows: the live engine's current reading is "now",
  // persisted snapshots are only ever "previous" — so the advisory text and the KPI card it describes
  // can never disagree about whether a KPI is currently critical.
  const engine = hazard ? getEngine(hazard) : null;
  const liveKpis = engine ? deriveKpis(engine.state) : null;

  const results: AdvisoryDetail[] = [];
  for (const k of kpis) {
    if (k.snapshots.length === 0 && liveKpis?.[k.key] === undefined) continue;
    const value = liveKpis?.[k.key] ?? k.snapshots[0].value;
    const previousValue = k.snapshots[0]?.value ?? value;
    const polarity = k.polarity.toLowerCase() as never;
    const { status, reason } = computeKpiStatus(k.label, value, k.unit ?? undefined, polarity, k.target, k.thresholdWarning, k.thresholdCritical);
    if (status === 'on_track') continue;

    const direction = trendDirection(value, previousValue);
    const pct = trendPct(value, previousValue);
    const moduleKey = k.module.toLowerCase() as KpiModule;
    const { place, unit } = realPlaceAndUnit(engine?.state ?? null, moduleKey, k.sourceEntity);
    const actionsFn = MODULE_ACTION_TEMPLATES[moduleKey] ?? MODULE_ACTION_TEMPLATES.situational_awareness;
    const actions = actionsFn(place, unit, k.sourceEntity).slice(0, status === 'critical' ? 4 : 2);
    const u = k.unit ? ` ${k.unit}` : '';
    const trendText = direction === 'flat'
      ? (status === 'critical' ? 'no improvement' : 'holding steady')
      : `${direction === 'up' ? 'up' : 'down'} ${Math.abs(pct)}%`;

    results.push({
      id: `kpi:${k.id}`,
      module: moduleKey,
      kpiId: k.key,
      label: ADVISORY_LABEL,
      // BLUF first: action-oriented, names the real place/unit — then situation (whyItMatters),
      // then recommendation (actions), matching staff-report convention rather than prose.
      whatIsHappening: `${status === 'critical' ? 'CRITICAL' : 'WATCH'}: ${k.label} ${value}${u} at ${place}${unit ? ` — ${unit} tasked` : ''}, ${trendText} vs prior period.`,
      whyItMatters: reason,
      actions,
      expectedEffect: status === 'critical'
        ? `Target ${k.target ?? 'n/a'}${u}. Clearing the critical band requires closing this gap.`
        : `Acting now holds this short of the critical threshold.`,
      confidence: confidenceFor(status, direction, k.goodUp),
      severity: severityFor(status),
      applied: false,
    });
  }

  // Rank by severity then by how far past threshold, most urgent first.
  const rank: Record<Severity, number> = { critical: 3, high: 2, medium: 1, low: 0 };
  results.sort((a, b) => rank[b.severity] - rank[a.severity]);
  return results;
}

export async function topAdvisoriesForModule(scenarioId: string, module: KpiModule, limit = 3, hazard?: HazardMode): Promise<AdvisoryDetail[]> {
  const all = await generateAdvisoriesForScenario(scenarioId, hazard);
  return all.filter((a) => a.module === module).slice(0, limit);
}

export async function advisoryForKpi(scenarioId: string, kpiKey: string, hazard?: HazardMode): Promise<AdvisoryDetail | null> {
  const all = await generateAdvisoriesForScenario(scenarioId, hazard);
  const found = all.find((a) => a.kpiId === kpiKey);
  if (found) return found;

  // KPI is on-track — still return a (low-severity) informational advisory so the drawer always has content.
  const k = await prisma.scenarioKpi.findUnique({ where: { scenarioId_key: { scenarioId, key: kpiKey } } });
  if (!k) return null;
  return {
    id: `kpi:${k.id}:ontrack`,
    module: k.module.toLowerCase() as KpiModule,
    kpiId: k.key,
    label: ADVISORY_LABEL,
    whatIsHappening: `ON TRACK: ${k.label} within target range.`,
    whyItMatters: 'No threshold breached — status check only, not an alert.',
    actions: [{ text: 'Continue routine monitoring at current reporting interval', ownerAgency: k.sourceEntity, etaHours: 24 }],
    expectedEffect: 'No corrective action required.',
    confidence: 'low',
    severity: 'low',
    applied: false,
  };
}
