import { prisma } from '../../db.js';
import { computeKpiStatus, trendDirection, trendPct as trendPctFn } from './kpiStatus.js';
import type { HazardMode, Horizon, KpiInsight, KpiSeriesPoint, KpiModule, KpiPolarity, ProvenanceType, VerificationStatusValue } from '@shared';
import { resolveScenarioId, getScenarioRegion } from '../../lib/scenarioRepo.js';

const HORIZON_HOURS: Record<Horizon, number> = { '12H': 12, '24H': 24, '7D': 168, '30D': 720, '90D': 2160, '180D': 4320, '1Y': 8760 };
const HORIZON_STEP_HOURS: Record<Horizon, number> = { '12H': 1, '24H': 2, '7D': 12, '30D': 48, '90D': 144, '180D': 288, '1Y': 576 };
const HORIZON_POINTS = 12;

const toneFromDb: Record<string, string> = { ACCENT: 'accent', INFO: 'info', SUCCESS: 'success', WARNING: 'warning', DANGER: 'danger', NEUTRAL: 'neutral' };

export async function getKpiInsight(
  hazard: HazardMode,
  kpiKey: string,
  horizon: Horizon,
  district: string | undefined,
  withForecast: boolean,
  withCompare: boolean,
): Promise<KpiInsight | null> {
  const scenarioId = await resolveScenarioId(hazard);
  if (!scenarioId) return null;

  const def = await prisma.scenarioKpi.findUnique({ where: { scenarioId_key: { scenarioId, key: kpiKey } } });
  if (!def) return null;

  const snapshots = await prisma.kpiSnapshot.findMany({ where: { kpiId: def.id }, orderBy: { recordedAt: 'asc' } });
  if (snapshots.length === 0) return null;

  const latest = snapshots[snapshots.length - 1];
  const polarity = def.polarity.toLowerCase() as KpiPolarity;
  const { status, reason } = computeKpiStatus(def.label, latest.value, def.unit ?? undefined, polarity, def.target, def.thresholdWarning, def.thresholdCritical);
  const region = await getScenarioRegion(scenarioId);

  const provenanceBlock = {
    sourceEntity: def.sourceEntity,
    sourceDocument: def.sourceDocument,
    provenance: def.provenance.toLowerCase() as ProvenanceType,
    verification: def.verification.toLowerCase() as VerificationStatusValue,
    derivedFrom: (def.derivedFrom as string[] | null) ?? undefined,
    reportingArea: region,
    lastUpdatedAt: def.lastUpdatedAt.toISOString(),
  };

  const base = {
    id: def.key,
    module: def.module.toLowerCase() as KpiModule,
    label: def.label,
    description: def.description,
    unit: def.unit ?? undefined,
    value: latest.value,
    target: def.target ?? undefined,
    tone: toneFromDb[def.tone] as KpiInsight['tone'],
    fmt: def.fmt.toLowerCase() as KpiInsight['fmt'],
    status,
    statusReason: reason,
    polarity,
    thresholdWarning: def.thresholdWarning ?? undefined,
    thresholdCritical: def.thresholdCritical ?? undefined,
    contextualExplanation: def.definition || '',
    drillDownTarget: def.drillDownTarget ?? undefined,
    displayType: def.displayType.toLowerCase() as KpiInsight['displayType'],
    insightKind: def.insightKind ?? undefined,
    provenanceBlock,
    comparisonPeriodLabel: def.comparisonPeriodLabel,
    definition: def.description,
  };

  // Table KPIs: the drawer renders OperationalInsightRow[] from a separate
  // endpoint, not a chart — skip the trend/forecast/breakdown computation.
  if (def.displayType === 'TABLE') {
    const prevSnap = snapshots[snapshots.length - 2] ?? latest;
    return {
      ...base,
      trendDirection: trendDirection(latest.value, prevSnap.value),
      trendPct: trendPctFn(latest.value, prevSnap.value),
      previousValue: prevSnap.value,
      series: [], forecastValue: latest.value, forecastRangePct: 0, vsPreviousPct: 0,
      breakdown: [], breakdownDimensionLabel: '', districts: [],
      advisory: { id: `rule.${def.key}`, text: reason, applied: false },
    };
  }

  const stepHours = HORIZON_STEP_HOURS[horizon];
  const totalHours = HORIZON_HOURS[horizon];
  const pointCount = Math.min(HORIZON_POINTS, Math.max(4, Math.round(totalHours / stepHours)));

  const series: KpiSeriesPoint[] = [];
  const histLen = snapshots.length;
  for (let i = pointCount; i >= 1; i--) {
    const idx = Math.max(0, histLen - 1 - Math.round((i * stepHours) / 1));
    const snap = snapshots[idx] ?? snapshots[0];
    const prevIdx = Math.max(0, idx - Math.round(totalHours / stepHours));
    const prevSnap = snapshots[prevIdx] ?? snap;
    const hoursBack = i * stepHours;
    const label = labelFor(-hoursBack, stepHours);
    series.push({ t: label, actual: snap.value, previous: withCompare ? prevSnap.value : undefined });
  }
  const periodAgoIdx = Math.max(0, histLen - 1 - Math.round(totalHours / 1));
  series.push({ t: 'NOW', actual: latest.value, previous: withCompare ? snapshots[periodAgoIdx]?.value : undefined });

  const trailing = snapshots.slice(-Math.min(snapshots.length, pointCount + 1)).map((s) => s.value);
  const trend = trailing.length >= 2 ? (trailing[trailing.length - 1] - trailing[0]) / (trailing.length - 1) : 0;
  const bandPct = 0.12;
  if (withForecast) {
    for (let i = 1; i <= pointCount; i++) {
      const projected = latest.value + trend * i;
      series.push({
        t: labelFor(i * stepHours, stepHours),
        forecast: Math.max(0, Math.round(projected)),
        bandLow: Math.max(0, Math.round(projected * (1 - bandPct))),
        bandHigh: Math.max(0, Math.round(projected * (1 + bandPct))),
      });
    }
  }

  const forecastValue = Math.max(0, Math.round(latest.value + trend * pointCount));
  const prevPeriodVal = snapshots[periodAgoIdx]?.value ?? latest.value;
  const vsPreviousPct = prevPeriodVal !== 0 ? Math.round(((latest.value - prevPeriodVal) / prevPeriodVal) * 1000) / 10 : 0;

  const districtRows = await prisma.district.findMany({ where: { scenarioId } });
  const totalPop = districtRows.reduce((a, d) => a + d.populationAffected, 0) || 1;
  const filtered = district && district !== 'All' ? districtRows.filter((d) => d.name === district) : districtRows;
  const breakdown = filtered
    .map((d) => ({ label: d.name, value: Math.round(latest.value * (d.populationAffected / totalPop)) }))
    .sort((a, b) => b.value - a.value);

  const appliedAdvisory = await prisma.advisory.findFirst({ where: { scenarioId, kpiId: kpiKey, appliedAt: { not: null } }, orderBy: { appliedAt: 'desc' } });
  const prevSnapForTrend = snapshots[snapshots.length - 2] ?? latest;

  return {
    ...base,
    trendDirection: trendDirection(latest.value, prevSnapForTrend.value),
    trendPct: trendPctFn(latest.value, prevSnapForTrend.value),
    previousValue: prevPeriodVal,
    series,
    forecastValue,
    forecastRangePct: Math.round(bandPct * 100),
    vsPreviousPct,
    breakdown,
    breakdownDimensionLabel: 'by district',
    districts: districtRows.map((d) => d.name),
    advisory: { id: appliedAdvisory?.id ?? `rule.${def.key}`, text: appliedAdvisory?.text ?? reason, applied: !!appliedAdvisory },
  };
}

function labelFor(hoursOffset: number, stepHours: number): string {
  const sign = hoursOffset > 0 ? '+' : hoursOffset < 0 ? '-' : '';
  const mag = Math.abs(hoursOffset);
  return stepHours >= 24 ? `T${sign}${Math.round(mag / 24)}d` : `T${sign}${mag}h`;
}
