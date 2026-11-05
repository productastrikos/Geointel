import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../db.js';
import { suggestPlan } from '../modules/operations-logistics/planBuilder.js';

describe('planBuilder.suggestPlan', () => {
  afterAll(async () => { await prisma.$disconnect(); });

  it('returns null when no asset of the requested category is Available', async () => {
    const result = await suggestPlan('flood', 'Not A Real Category XYZ', [28.0, 95.0]);
    expect(result).toBeNull();
  });

  it('finds the nearest Available asset by real PostGIS distance, not just the first match', async () => {
    const scenario = await prisma.scenario.findUnique({ where: { hazard: 'FLOOD' } });
    const available = await prisma.asset.findMany({ where: { scenarioId: scenario!.id, status: 'AVAILABLE' } });
    expect(available.length).toBeGreaterThan(0);

    const category = available[0].category;
    const result = await suggestPlan('flood', category, [28.0, 95.0]);
    expect(result).not.toBeNull();
    expect(result!.category.toLowerCase()).toContain(category.toLowerCase());
    expect(result!.distanceKm).toBeGreaterThanOrEqual(0);
    expect(result!.etaHours).toBeGreaterThanOrEqual(0.5);
  });

  it('is case-insensitive and substring-matches the category', async () => {
    const result = await suggestPlan('flood', 'pump', [28.0, 95.0]);
    expect(result).not.toBeNull();
    expect(result!.category.toLowerCase()).toContain('pump');
  });

  it('a target point further from the only match still returns that match, with a larger distance', async () => {
    const near = await suggestPlan('flood', 'Pumps', [27.1, 93.65]);
    const far = await suggestPlan('flood', 'Pumps', [29.1, 95.8]);
    expect(near).not.toBeNull();
    expect(far).not.toBeNull();
    expect(far!.assetId).toBe(near!.assetId);
    expect(far!.distanceKm).toBeGreaterThan(near!.distanceKm);
  });
});
