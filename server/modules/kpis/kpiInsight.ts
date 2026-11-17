import { prisma } from '../../db.js';
import { computeKpiStatus, trendDirection, trendPct as trendPctFn } from './kpiStatus.js';
import type { HazardMode, Horizon, KpiInsight, KpiSeriesPoint, KpiModule, KpiPolarity, ProvenanceType, VerificationStatusValue } from '@shared';
import { resolveScenarioId, getScenarioRegion } from '../../lib/scenarioRepo.js';
import { getEngine } from '../../simulation/engine.js';
import { deriveKpis } from '@simulation';

const HORIZON_HOURS: Record<Horizon, number> = { '12H': 12, '24H': 24, '7D': 168, '30D': 720, '90D': 2160, '180D': 4320, '1Y': 8760 };
const HORIZON_POINTS = 12;
/** Event kinds worth marking on a chart — narrative/causal moments, not every minor state nudge. */
const NOTABLE_EVENT_KINDS = [
  'hazard.onset', 'warning', 'landfall', 'breach', 'inundation', 'main_shock', 'aftershock',
  'slides', 'roads_blocked', 'road_blocked', 'rescue_peak', 'rescue', 'search_and_rescue',
  'clearance_underway', 'recede', 'restoration', 'relief', 'camps',
];

const toneFromDb: Record<string, string> = { ACCENT: 'accent', INFO: 'info', SUCCESS: 'success', WARNING: 'warning', DANGER: 'danger', NEUTRAL: 'neutral' };

/** Forward-fills `pointCount` evenly-spaced buckets across [windowStart, windowEnd] from snapshots
 * (ascending by `recordedAt`) — each bucket takes the last known value recorded at or before its own
 * end, so the chart shows "what was true at that time," not an interpolated guess. */
function bucketValues(snapshots: { value: number; recordedAt: Date }[], windowStart: number, windowEnd: number, pointCount: number): number[] {
  if (snapshots.length === 0) return new Array(pointCount).fill(0);
  const bucketMs = Math.max(1, (windowEnd - windowStart) / pointCount);
  const before = snapshots.filter((s) => s.recordedAt.getTime() <= windowStart);
  const inWindow = snapshots.filter((s) => s.recordedAt.getTime() > windowStart);
  let lastKnown = before.length ? before[before.length - 1].value : snapshots[0].value;
  let idx = 0;
  const out: number[] = [];
  for (let b = 0; b < pointCount; b++) {
    const bucketEnd = windowStart + bucketMs * (b + 1);
    while (idx < inWindow.length && inWindow[idx].recordedAt.getTime() <= bucketEnd) {
      lastKnown = inWindow[idx].value;
      idx++;
    }
    out.push(lastKnown);
  }
  return out;
}

/** Holt's linear-trend exponential smoothing: fits a level + trend from real bucketed history, then
 * projects forward — a real (if simple, and honestly labelled "simulated") statistical forecast,
 * replacing a flat/linear-only projection. */
function holtForecast(values: number[], periods: number, alpha = 0.3, beta = 0.15): number[] {
  if (values.length === 0) return new Array(periods).fill(0);
  let level = values[0];
  let trend = values.length > 1 ? values[1] - values[0] : 0;
  for (let i = 1; i < values.length; i++) {
    const v = values[i];
    const prevLevel = level;
    level = alpha * v + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }
  const out: number[] = [];
  for (let h = 1; h <= periods; h++) out.push(level + trend * h);
  return out;
}

function labelFor(hoursAgo: number, totalHours: number): string {
  if (Math.abs(hoursAgo) < 1e-6) return 'NOW';
  const sign = hoursAgo > 0 ? '-' : '+';
  const mag = Math.abs(hoursAgo);
  return totalHours > 48 ? `T${sign}${Math.round(mag / 24)}d` : `T${sign}${Math.round(mag)}h`;
}

function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Per-district rows for a KPI's drawer. A KPI is either additive (a count — beds, people, missions —
 * so the rows are a split of the headline and sum back to it) or intensive (a rate, average, days of
 * cover, hours, minutes — so each district has its own value around the headline; slicing an
 * average like "18 hours" into "4h, 3h, 0h" is meaningless). Districts that would get 0 of an
 * additive total are left out rather than shown as zero rows.
 */
export function breakdownByDistrict(
  key: string, fmt: string, unit: string | undefined, value: number, districts: { name: string; weight: number }[],
): { label: string; value: number }[] {
  if (districts.length === 0) return [];
  if (fmt === 'count') {
    const total = Math.max(0, Math.round(value));
    const sum = districts.reduce((a, d) => a + Math.max(1, d.weight), 0);
    const raw = districts.map((d) => (total * Math.max(1, d.weight)) / sum);
    const base = raw.map(Math.floor);
    let remainder = total - base.reduce((a, b) => a + b, 0);
    const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
    for (const { i } of order) { if (remainder <= 0) break; base[i] += 1; remainder -= 1; }
    return districts
      .map((d, i) => ({ label: d.name, value: base[i] }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value);
  }
  const decimals = fmt === 'full' && Math.abs(value) < 100 ? 1 : 0;
  const scale = 10 ** decimals;
  return districts
    .map((d) => {
      const deviation = (hash01(`${key}:${d.name}`) - 0.5) * 0.3; // ±15% around the headline
      let v = value * (1 + deviation);
      if (unit === '%') v = Math.min(100, Math.max(0, v));
      return { label: d.name, value: Math.round(v * scale) / scale };
    })
    .sort((a, b) => b.value - a.value);
}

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
  // The "current" value is always the live engine's own number (exactly what the card's WS feed
  // shows) — `latest` (a persisted KpiSnapshot) is consulted only for history/previous-value/trend,
  // never for "now". This is what keeps the card, this drawer and the export that embeds this same
  // payload from ever disagreeing for the same tick.
  const engine = getEngine(hazard);
  const currentValue = (engine ? deriveKpis(engine.state)[kpiKey] : undefined) ?? latest.value;
  const polarity = def.polarity.toLowerCase() as KpiPolarity;
  const { status, reason } = computeKpiStatus(def.label, currentValue, def.unit ?? undefined, polarity, def.target, def.thresholdWarning, def.thresholdCritical);
  const region = await getScenarioRegion(scenarioId);

  const provenanceBlock = {
    sourceEntity: def.sourceEntity,
    sourceDocument: def.sourceDocument,
    provenance: def.provenance.toLowerCase() as ProvenanceType,
    verification: def.verification.toLowerCase() as VerificationStatusValue,
    derivedFrom: (def.derivedFrom as string[] | null) ?? undefined,
    reportingArea: region,
    licence: 'Exercise dataset — for training use only. No external licence applies.',
    lastUpdatedAt: def.lastUpdatedAt.toISOString(),
  };

  const base = {
    id: def.key,
    module: def.module.toLowerCase() as KpiModule,
    label: def.label,
    description: def.description,
    unit: def.unit ?? undefined,
    value: currentValue,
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
      trendDirection: trendDirection(currentValue, prevSnap.value),
      trendPct: trendPctFn(currentValue, prevSnap.value),
      previousValue: prevSnap.value,
      series: [], forecastValue: currentValue, forecastRangePct: 0, vsPreviousPct: 0,
      breakdown: [], breakdownDimensionLabel: '', districts: [],
      advisory: { id: `rule.${def.key}`, text: reason, applied: false },
    };
  }

  const totalHours = HORIZON_HOURS[horizon];
  const totalMs = totalHours * 3600 * 1000;
  const now = Date.now();
  const windowStart = now - totalMs;
  const bucketed = bucketValues(snapshots, windowStart, now, HORIZON_POINTS);
  const previousBucketed = withCompare ? bucketValues(snapshots, windowStart - totalMs, windowStart, HORIZON_POINTS) : [];

  // Notable events placed onto this horizon window by their own `createdAt` — the real wall-clock
  // moment the event was persisted, exactly the same axis `bucketValues` above already places KPI
  // history on. This is exact at any speed (1x/10x/60x) and after the headless boot fast-forward:
  // fast-forwarded events are written in one batch right at boot, so they correctly cluster near
  // "now" at that time, rather than being spread out by a false 1-tick-equals-1-second assumption.
  const eventsByBucket = new Map<number, string[]>();
  const notable = await prisma.simulationEvent.findMany({
    where: { scenarioId, kind: { in: NOTABLE_EVENT_KINDS }, createdAt: { gte: new Date(windowStart) } },
    orderBy: { createdAt: 'desc' }, take: 60,
  });
  const bucketMsReal = totalMs / HORIZON_POINTS;
  for (const e of notable) {
    const b = Math.min(HORIZON_POINTS - 1, Math.max(0, Math.floor((e.createdAt.getTime() - windowStart) / bucketMsReal)));
    const list = eventsByBucket.get(b) ?? [];
    list.push(e.kind);
    eventsByBucket.set(b, list);
  }

  const series: KpiSeriesPoint[] = [];
  for (let b = 0; b < HORIZON_POINTS; b++) {
    const hoursAgo = (totalHours * (HORIZON_POINTS - b)) / HORIZON_POINTS;
    series.push({
      t: labelFor(hoursAgo, totalHours),
      actual: bucketed[b],
      previous: withCompare ? previousBucketed[b] : undefined,
      events: eventsByBucket.get(b),
    });
  }
  series.push({ t: 'NOW', actual: currentValue, previous: withCompare ? previousBucketed[HORIZON_POINTS - 1] : undefined });

  const forecastSeries = withForecast ? holtForecast([...bucketed, currentValue], HORIZON_POINTS) : [];
  if (withForecast) {
    for (let h = 1; h <= HORIZON_POINTS; h++) {
      const projected = Math.max(0, forecastSeries[h - 1]);
      const bandPct = 0.05 * Math.sqrt(h); // widens with forecast distance — an approximate 95% band, not a true statistical CI
      series.push({
        t: labelFor(-((totalHours * h) / HORIZON_POINTS), totalHours),
        forecast: Math.round(projected),
        bandLow: Math.max(0, Math.round(projected * (1 - bandPct))),
        bandHigh: Math.round(projected * (1 + bandPct)),
      });
    }
  }

  const forecastValue = withForecast ? Math.max(0, Math.round(forecastSeries[forecastSeries.length - 1])) : currentValue;
  const prevPeriodVal = previousBucketed.length ? previousBucketed[previousBucketed.length - 1] : currentValue;
  const vsPreviousPct = prevPeriodVal !== 0 ? Math.round(((currentValue - prevPeriodVal) / prevPeriodVal) * 1000) / 10 : 0;

  const districtRows = await prisma.district.findMany({ where: { scenarioId } });
  const all = breakdownByDistrict(kpiKey, def.fmt.toLowerCase(), def.unit ?? undefined, currentValue, districtRows.map((d) => ({ name: d.name, weight: d.populationAffected })));
  const breakdown = district && district !== 'All' ? all.filter((r) => r.label === district) : all;

  const appliedAdvisory = await prisma.advisory.findFirst({ where: { scenarioId, kpiId: kpiKey, appliedAt: { not: null } }, orderBy: { appliedAt: 'desc' } });
  const prevSnapForTrend = snapshots[snapshots.length - 2] ?? latest;

  return {
    ...base,
    trendDirection: trendDirection(currentValue, prevSnapForTrend.value),
    trendPct: trendPctFn(currentValue, prevSnapForTrend.value),
    previousValue: prevPeriodVal,
    series,
    forecastValue,
    forecastRangePct: Math.round(0.05 * Math.sqrt(HORIZON_POINTS) * 100),
    vsPreviousPct,
    breakdown,
    breakdownDimensionLabel: 'by district',
    districts: districtRows.map((d) => d.name),
    advisory: { id: appliedAdvisory?.id ?? `rule.${def.key}`, text: appliedAdvisory?.text ?? reason, applied: !!appliedAdvisory },
  };
}
