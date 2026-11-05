import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../db.js';
import { generateAdvisoriesForScenario, advisoryForKpi, topAdvisoriesForModule } from '../modules/kpis/advisoryEngine.js';

describe('advisoryEngine (brief §6: rule-based, simulated, isolated module)', () => {
  afterAll(async () => { await prisma.$disconnect(); });

  it('only generates advisories for KPIs that are not on_track (on_track never appears, since its severity is always low and low is filtered out upstream)', async () => {
    const scenario = await prisma.scenario.findUnique({ where: { hazard: 'FLOOD' } });
    const advisories = await generateAdvisoriesForScenario(scenario!.id);
    expect(advisories.length).toBeGreaterThan(0);
    expect(advisories.every((a) => a.severity === 'critical' || a.severity === 'high')).toBe(true);
  });

  it('every advisory is labelled as a simulated rule-based advisory, never a real model', async () => {
    const scenario = await prisma.scenario.findUnique({ where: { hazard: 'FLOOD' } });
    const advisories = await generateAdvisoriesForScenario(scenario!.id);
    for (const a of advisories) expect(a.label).toBe('Rule-based advisory (simulated)');
  });

  it('ranks advisories by severity, most critical first', async () => {
    const scenario = await prisma.scenario.findUnique({ where: { hazard: 'FLOOD' } });
    const advisories = await generateAdvisoriesForScenario(scenario!.id);
    const rank: Record<string, number> = { critical: 3, high: 2, medium: 1, low: 0 };
    for (let i = 1; i < advisories.length; i++) {
      expect(rank[advisories[i - 1].severity]).toBeGreaterThanOrEqual(rank[advisories[i].severity]);
    }
  });

  it('topAdvisoriesForModule never returns more than the requested limit, all from that module', async () => {
    const scenario = await prisma.scenario.findUnique({ where: { hazard: 'FLOOD' } });
    const top = await topAdvisoriesForModule(scenario!.id, 'ndrf', 3);
    expect(top.length).toBeLessThanOrEqual(3);
    expect(top.every((a) => a.module === 'ndrf')).toBe(true);
  });

  it('advisoryForKpi always returns something, even for an on-track KPI (informational, low severity)', async () => {
    const scenario = await prisma.scenario.findUnique({ where: { hazard: 'FLOOD' } });
    // team_availability is unlikely to always be breaching threshold; whichever it is, a detail must come back.
    const detail = await advisoryForKpi(scenario!.id, 'team_availability');
    expect(detail).not.toBeNull();
    expect(detail!.actions.length).toBeGreaterThan(0);
  });

  it('returns null for an unknown KPI key', async () => {
    const scenario = await prisma.scenario.findUnique({ where: { hazard: 'FLOOD' } });
    const detail = await advisoryForKpi(scenario!.id, 'not_a_real_kpi_key');
    expect(detail).toBeNull();
  });
});
