import { prisma } from '../../db.js';
import { computeKpiStatus, trendDirection, trendPct } from './kpiStatus.js';
import { deriveKpis } from '@simulation';
import { getEngine } from '../../simulation/engine.js';
import type { AdvisoryAction, AdvisoryConfidenceValue, AdvisoryDetail, KpiModule, Severity } from '@shared';
import type { HazardMode } from '@shared';

const ADVISORY_LABEL = 'Rule-based advisory (simulated)';

/**
 * The advisory rule engine, isolated behind this module (brief §6: "Make the
 * advisory rule engine a separate module so a real model can replace it
 * later"). Every advisory is generated from real KPI values/thresholds/
 * trends already in the database — nothing here invents a fact beyond that
 * data. Swapping in a real model means replacing the body of
 * generateAdvisoryForKpi(); the API routes and the return shape
 * (AdvisoryDetail) would not need to change.
 */

const MODULE_ACTION_TEMPLATES: Record<KpiModule, (kpiLabel: string, sourceEntity: string) => AdvisoryAction[]> = {
  situational_awareness: (kpiLabel, sourceEntity) => [
    { text: `Dispatch a field assessment team to the worst-affected zones for ${kpiLabel}`, ownerAgency: 'DDMA', etaHours: 4 },
    { text: `Cross-check ${kpiLabel.toLowerCase()} against the latest ${sourceEntity} report before briefing the EOC`, ownerAgency: sourceEntity, etaHours: 2 },
    { text: 'Flag the affected districts on the situational map for commander review', ownerAgency: 'State EOC', etaHours: 1 },
  ],
  resources: (kpiLabel, sourceEntity) => [
    { text: `Raise a replenishment request through the Resources module for ${kpiLabel.toLowerCase()}`, ownerAgency: 'District Supply Officer', etaHours: 6 },
    { text: `Reallocate available stock from lower-severity districts to cover the gap`, ownerAgency: 'SEOC / DEOC', etaHours: 4 },
    { text: `Confirm current figures with ${sourceEntity} before escalating`, ownerAgency: sourceEntity, etaHours: 2 },
  ],
  ndrf: (kpiLabel, _sourceEntity) => [
    { text: `Task an additional NDRF team to address ${kpiLabel.toLowerCase()}`, ownerAgency: 'NDRF Battalion HQ', etaHours: 3 },
    { text: 'Review the pending rescue mission queue and re-prioritise by severity', ownerAgency: 'NDRF Operations Control Room', etaHours: 1 },
    { text: 'Request air support if ground response time continues to breach threshold', ownerAgency: 'IAF Liaison', etaHours: 6 },
  ],
  operations: (kpiLabel, _sourceEntity) => [
    { text: `Identify an alternate route to restore delivery flow affecting ${kpiLabel.toLowerCase()}`, ownerAgency: 'PWD / BRO', etaHours: 8 },
    { text: 'Re-sequence the delivery schedule to prioritise the most overdue consignments', ownerAgency: 'Logistics Dispatch', etaHours: 2 },
    { text: 'Open a dedicated comms channel with the affected district control room', ownerAgency: 'District Control Room', etaHours: 1 },
  ],
  after_action: (kpiLabel, _sourceEntity) => [
    { text: `Assign an owner and due date to close out the gap behind ${kpiLabel.toLowerCase()}`, ownerAgency: 'After-Action Review Board', etaHours: 24 },
    { text: 'Schedule a joint tri-service review of the affected procedure', ownerAgency: 'State EOC', etaHours: 48 },
    { text: 'Update the training calendar to cover the identified gap', ownerAgency: 'Training Cell', etaHours: 72 },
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
    const actionsFn = MODULE_ACTION_TEMPLATES[moduleKey] ?? MODULE_ACTION_TEMPLATES.situational_awareness;
    const actions = actionsFn(k.label, k.sourceEntity).slice(0, status === 'critical' ? 4 : 2);

    results.push({
      id: `kpi:${k.id}`,
      module: moduleKey,
      kpiId: k.key,
      label: ADVISORY_LABEL,
      whatIsHappening: `${k.label} is ${value}${k.unit ? ` ${k.unit}` : ''}, ${
        direction === 'flat'
          ? status === 'critical' ? 'remaining at a critical level with no improvement' : 'holding steady'
          : `${direction === 'up' ? 'up' : 'down'} ${Math.abs(pct)}%`
      } vs the previous period.`,
      whyItMatters: reason,
      actions,
      expectedEffect: status === 'critical'
        ? `Bringing ${k.label.toLowerCase()} back toward target (${k.target ?? 'n/a'}${k.unit ? ` ${k.unit}` : ''}) would move this KPI out of the critical band.`
        : `Addressing this now should prevent ${k.label.toLowerCase()} from reaching the critical threshold.`,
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
    whatIsHappening: `${k.label} is within its target range.`,
    whyItMatters: 'No threshold has been breached — this is a status check, not an alert.',
    actions: [{ text: 'Continue routine monitoring at the current reporting interval', ownerAgency: k.sourceEntity, etaHours: 24 }],
    expectedEffect: 'Maintains current performance; no corrective action required.',
    confidence: 'low',
    severity: 'low',
    applied: false,
  };
}
