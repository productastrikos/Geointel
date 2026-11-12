import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../db.js';
import { resetEngine } from '../simulation/engine.js';
import { loadModuleKpis } from '../lib/scenarioRepo.js';
import { generateAdvisoriesForScenario } from '../modules/kpis/advisoryEngine.js';
import { resolveScenarioId } from '../lib/scenarioRepo.js';
import { KPI_CATALOG } from '../seed/kpiCatalog.js';
import type { HazardMode, KpiModule } from '@shared';
import type { KpiModuleKey } from '@prisma/client';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const MODULE_TO_DB: Record<KpiModule, KpiModuleKey> = {
  situational_awareness: 'SITUATIONAL_AWARENESS', resources: 'RESOURCES', ndrf: 'NDRF',
  operations: 'OPERATIONS', after_action: 'AFTER_ACTION',
};
const MODULES = Object.keys(MODULE_TO_DB) as KpiModule[];

/** Whole-word match only — catches "casualty"/"casualties"/"deaths"/"dead"/"injured"/"missing" as a
 * count or label, never a false positive on an unrelated word that merely contains one as a
 * substring. Deliberately excludes capability-description words like "evacuation", which are not a
 * death/injury/missing COUNT (brief rule 2 is about counts, not the broader concept of a hazard). */
const FORBIDDEN = /\b(casualt(?:y|ies)|deaths?|dead|injured|injuries|missing)\b/i;

function assertClean(label: string, text: string | null | undefined) {
  if (!text) return;
  const match = text.match(FORBIDDEN);
  expect(match, `${label} contains forbidden word "${match?.[0]}": "${text}"`).toBeNull();
}

describe('casualty removal (KPI rebuild rule 2): no deaths/injured/missing counts on any rendered tile or advisory', () => {
  afterAll(async () => { await prisma.$disconnect(); });

  it('the active KPI catalog itself no longer defines confirmed_casualties or missing_persons', () => {
    const keys = KPI_CATALOG.map((k) => k.key);
    expect(keys).not.toContain('confirmed_casualties');
    expect(keys).not.toContain('missing_persons');
  });

  it('no catalog entry\'s label/description/contextualExplanation mentions a casualty/death/injury/missing count', () => {
    for (const meta of KPI_CATALOG) {
      assertClean(`catalog ${meta.key}.label`, meta.label);
      assertClean(`catalog ${meta.key}.description`, meta.description);
      assertClean(`catalog ${meta.key}.contextualExplanation`, meta.contextualExplanation);
    }
  });

  for (const hazard of HAZARDS) {
    it(`${hazard}: no rendered KPI card (any module) mentions a casualty/death/injury/missing count`, async () => {
      const engine = await resetEngine(hazard);
      expect(engine).toBeTruthy();
      if (!engine) return;
      const scenarioId = await resolveScenarioId(hazard);
      expect(scenarioId).toBeTruthy();
      if (!scenarioId) return;

      for (const mod of MODULES) {
        const cards = await loadModuleKpis(scenarioId, MODULE_TO_DB[mod], hazard);
        for (const card of cards) {
          assertClean(`${hazard}/${mod} card ${card.id}.label`, card.label);
          assertClean(`${hazard}/${mod} card ${card.id}.description`, card.description);
          assertClean(`${hazard}/${mod} card ${card.id}.footText`, card.footText);
          assertClean(`${hazard}/${mod} card ${card.id}.statusReason`, card.statusReason);
        }
      }
    });

    it(`${hazard}: no generated advisory mentions a casualty/death/injury/missing count`, async () => {
      const scenarioId = await resolveScenarioId(hazard);
      expect(scenarioId).toBeTruthy();
      if (!scenarioId) return;
      const advisories = await generateAdvisoriesForScenario(scenarioId, hazard);
      for (const a of advisories) {
        assertClean(`${hazard} advisory ${a.kpiId}.whatIsHappening`, a.whatIsHappening);
        assertClean(`${hazard} advisory ${a.kpiId}.whyItMatters`, a.whyItMatters);
        assertClean(`${hazard} advisory ${a.kpiId}.expectedEffect`, a.expectedEffect);
        for (const action of a.actions) assertClean(`${hazard} advisory ${a.kpiId}.action`, action.text);
      }
    });
  }
});
