import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../db.js';
import { computeAdvisorySummary, ADVISORY_CONFIG } from '../modules/kpis/advisoryRules.js';

/**
 * Integration tests against the seeded dev database (no mocking layer in
 * this project — see README "Known simplifications"). Run `npm run db:seed`
 * first; these tests only read data, so they are safe to re-run.
 */
describe('advisoryRules.computeAdvisorySummary', () => {
  afterAll(async () => { await prisma.$disconnect(); });

  it('resolves a summary for all four seeded hazard scenarios', async () => {
    for (const hazard of ['cyclone', 'flood', 'landslide', 'seismic'] as const) {
      const summary = await computeAdvisorySummary(hazard);
      expect(summary).not.toBeNull();
    }
  });

  it('counts gaps and ranks topGaps by severity, most severe first', async () => {
    const summary = await computeAdvisorySummary('flood');
    expect(summary).not.toBeNull();
    expect(summary!.gapCount).toBeGreaterThan(0);
    expect(summary!.topGaps.length).toBeLessThanOrEqual(ADVISORY_CONFIG.topGapCount);

    const rank: Record<string, number> = { critical: 3, high: 2, medium: 1, low: 0 };
    for (let i = 1; i < summary!.topGaps.length; i++) {
      expect(rank[summary!.topGaps[i - 1].severity]).toBeGreaterThanOrEqual(rank[summary!.topGaps[i].severity]);
    }
  });

  it('criticalDistrictCount only counts high/critical relief gaps, per config thresholds', async () => {
    const scenario = await prisma.scenario.findUnique({ where: { hazard: 'FLOOD' } });
    const relief = await prisma.reliefDistribution.findMany({ where: { scenarioId: scenario!.id } });
    const expected = relief.filter((r) => ADVISORY_CONFIG.criticalReliefGapSeverities.includes(r.gapSeverity.toLowerCase() as never)).length;

    const summary = await computeAdvisorySummary('flood');
    expect(summary!.criticalDistrictCount).toBe(expected);
  });
});
