import { prisma } from '../../db.js';

/**
 * The brief's acceptance check: "the validation script reports zero missing
 * fields." Runs after seeding — queries every ScenarioKpi row back out and
 * checks every field the KPI contract (brief §1) requires is actually
 * present and non-empty, not just that the DB's NOT NULL constraints were
 * satisfied (a constraint allows an empty string; this check does not).
 * Throws (and seed/run.ts exits non-zero) if anything is missing.
 */
export async function validateKpiContract(): Promise<void> {
  const kpis = await prisma.scenarioKpi.findMany({ include: { scenario: true, snapshots: { take: 1 } } });
  const problems: string[] = [];

  for (const k of kpis) {
    const label = `${k.scenario.hazard}/${k.key}`;
    const requireNonEmpty = (field: string, value: unknown) => {
      if (value === null || value === undefined || value === '') problems.push(`${label}: missing "${field}"`);
    };

    requireNonEmpty('module', k.module);
    requireNonEmpty('label (name)', k.label);
    requireNonEmpty('description', k.description);
    requireNonEmpty('fmt (unit format)', k.fmt);
    requireNonEmpty('sourceEntity', k.sourceEntity);
    requireNonEmpty('sourceDocument', k.sourceDocument);
    requireNonEmpty('provenance', k.provenance);
    requireNonEmpty('verification', k.verification);
    requireNonEmpty('polarity', k.polarity);
    requireNonEmpty('contextualExplanation', k.contextualExplanation);
    requireNonEmpty('displayType', k.displayType);
    requireNonEmpty('comparisonPeriodLabel', k.comparisonPeriodLabel);
    requireNonEmpty('lastUpdatedAt', k.lastUpdatedAt);

    if (k.target === null) problems.push(`${label}: missing "target"`);
    if (k.polarity !== 'NEUTRAL' && k.thresholdWarning === null) problems.push(`${label}: missing "thresholdWarning"`);
    if (k.polarity !== 'NEUTRAL' && k.thresholdCritical === null) problems.push(`${label}: missing "thresholdCritical"`);
    if (k.provenance === 'DERIVED' && (!k.derivedFrom || (Array.isArray(k.derivedFrom) && k.derivedFrom.length === 0))) {
      problems.push(`${label}: provenance is DERIVED but "derivedFrom" input datasets are missing`);
    }
    if (k.displayType === 'TABLE' && !k.insightKind) problems.push(`${label}: displayType is TABLE but "insightKind" is missing`);
    if (k.snapshots.length === 0) problems.push(`${label}: no KpiSnapshot history (no current value)`);
    if (k.provenance === 'LIVE') problems.push(`${label}: provenance is LIVE — this PoC must label every KPI Simulated/Derived, never Live`);
  }

  if (problems.length > 0) {
    console.error(`\nKPI contract validation FAILED — ${problems.length} missing field(s):`);
    for (const p of problems) console.error('  - ' + p);
    throw new Error(`KPI contract validation failed with ${problems.length} issue(s). See above.`);
  }

  console.log(`KPI contract validation passed — ${kpis.length} KPIs, zero missing fields.`);
}
