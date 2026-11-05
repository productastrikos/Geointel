import { prisma } from '../../db.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import type { AdvisorySummary, HazardMode, Severity } from '@shared';

/** Thresholds live here, not in the UI — the brief's "rule-based advisories ... thresholds in config, not hardcoded in the UI". */
export const ADVISORY_CONFIG = {
  criticalReliefGapSeverities: ['high', 'critical'] as Severity[],
  topGapCount: 4,
};

const severityFromDb: Record<string, Severity> = { LOW: 'low', MEDIUM: 'medium', HIGH: 'high', CRITICAL: 'critical' };

export async function computeAdvisorySummary(hazard: HazardMode): Promise<AdvisorySummary | null> {
  const scenarioId = await resolveScenarioId(hazard);
  if (!scenarioId) return null;

  const gaps = await prisma.gap.findMany({ where: { scenarioId }, orderBy: { severity: 'desc' } });
  const relief = await prisma.reliefDistribution.findMany({ where: { scenarioId } });

  const criticalDistrictCount = relief.filter((r) =>
    ADVISORY_CONFIG.criticalReliefGapSeverities.includes(r.gapSeverity.toLowerCase() as Severity),
  ).length;

  const severityRank: Record<Severity, number> = { critical: 3, high: 2, medium: 1, low: 0 };
  const topGaps = [...gaps]
    .sort((a, b) => severityRank[severityFromDb[b.severity]] - severityRank[severityFromDb[a.severity]])
    .slice(0, ADVISORY_CONFIG.topGapCount)
    .map((g) => ({ id: g.id, title: g.title, location: g.location, severity: severityFromDb[g.severity] }));

  return {
    gapCount: gaps.length,
    criticalDistrictCount,
    topGaps,
  };
}
