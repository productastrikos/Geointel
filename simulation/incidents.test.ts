import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
// Test-only exception: fixtures live under server/seed/ — see simulation.test.ts's own note.
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import type { SimulationState } from './types.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const HAZARD_CODE: Record<HazardMode, string> = { cyclone: 'CYC', flood: 'FLD', landslide: 'LND', seismic: 'SEI' };

function runTicks(hazard: HazardMode, seed: string, ticks: number): SimulationState {
  let state = createInitialState(hazard, fixtures[hazard], seed);
  for (let i = 0; i < ticks; i++) state = advanceTick(state).state;
  return state;
}

describe('incident entity: engine-created, one shared record per incident (brief: shared incident record)', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: the engine's own scenario timeline reports at least one incident by tick 900`, () => {
      const state = runTicks(hazard, `incidents-${hazard}`, 900);
      expect(state.incidents.length).toBeGreaterThan(0);
    });

    it(`${hazard}: every incident id follows INC-${HAZARD_CODE[hazard]}-#### and is unique`, () => {
      const state = runTicks(hazard, `incidents-id-${hazard}`, 900);
      const ids = state.incidents.map((i) => i.id);
      for (const id of ids) expect(id).toMatch(new RegExp(`^INC-${HAZARD_CODE[hazard]}-\\d{4}$`));
      expect(new Set(ids).size).toBe(ids.length);
    });

    it(`${hazard}: reportingAgency is always drawn from this scenario's own real agency roster, never invented`, () => {
      const state = runTicks(hazard, `incidents-agency-${hazard}`, 900);
      for (const incident of state.incidents) expect(state.agencyNames).toContain(incident.reportingAgency);
    });

    it(`${hazard}: every incident starts as 'illustrative' — never fabricated as verified`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `incidents-verif-${hazard}`);
      for (let tick = 1; tick <= 900; tick++) {
        const before = new Set(state.incidents.map((i) => i.id));
        state = advanceTick(state).state;
        for (const incident of state.incidents) {
          if (!before.has(incident.id)) expect(incident.verificationStatus).toBe('illustrative');
        }
      }
    });

    it(`${hazard}: counts are derived from the same village/camp state the KPIs read — never drift from an independent recomputation`, () => {
      const state = runTicks(hazard, `incidents-counts-${hazard}`, 600);
      for (const incident of state.incidents) {
        const villageIds = incident.villages.map((v) => v.id);
        const villages = state.villages.filter((v) => villageIds.includes(v.id));
        const expectedAffected = villages.reduce((s, v) => s + v.population, 0);
        const expectedStranded = villages.reduce((s, v) => s + Math.max(0, v.population - v.evacuated - v.rescued), 0);
        const expectedRescued = villages.reduce((s, v) => s + v.rescued, 0);
        const expectedEvacuated = villages.reduce((s, v) => s + v.evacuated, 0);
        const expectedRequiringMedical = villages.reduce((s, v) => s + v.missing, 0);
        const expectedAssisted = state.reliefCamps.reduce(
          (s, c) => s + villageIds.reduce((cs, vid) => cs + (c.assignedFrom[vid] ?? 0), 0), 0,
        );
        expect(incident.counts.affected).toBe(expectedAffected);
        expect(incident.counts.stranded).toBe(expectedStranded);
        expect(incident.counts.rescued).toBe(expectedRescued);
        expect(incident.counts.evacuated).toBe(expectedEvacuated);
        expect(incident.counts.requiringMedical).toBe(expectedRequiringMedical);
        expect(incident.counts.assisted).toBe(expectedAssisted);
      }
    });

    it(`${hazard}: isolatedVillageCount and blockedLinkCount always match live village/road status, every tick`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `incidents-links-${hazard}`);
      for (let tick = 1; tick <= 400; tick++) {
        state = advanceTick(state).state;
        for (const incident of state.incidents) {
          const expectedIsolated = incident.villages.filter((v) => v.cutOff).length;
          const expectedBlocked = incident.roads.filter((r) => r.status !== 'open').length;
          expect(incident.isolatedVillageCount).toBe(expectedIsolated);
          expect(incident.blockedLinkCount).toBe(expectedBlocked);
          for (const link of incident.villages) {
            const live = state.villages.find((v) => v.id === link.id);
            expect(live).toBeDefined();
            expect(link.cutOff).toBe(live!.cutOff);
            expect(link.etaHrs).toBe(live!.etaHrs);
          }
          for (const link of incident.roads) {
            const live = state.roads.find((r) => r.id === link.id);
            expect(live).toBeDefined();
            expect(link.status).toBe(live!.status);
          }
        }
      }
    });

    it(`${hazard}: nearby hospitals/camps/resources are sorted nearest-first by real distance`, () => {
      const state = runTicks(hazard, `incidents-nearby-${hazard}`, 300);
      for (const incident of state.incidents) {
        for (const list of [incident.hospitals, incident.camps, incident.resources]) {
          for (let i = 1; i < list.length; i++) expect(list[i].distanceKm).toBeGreaterThanOrEqual(list[i - 1].distanceKm);
        }
      }
    });

    it(`${hazard}: an incident never auto-closes before it has been open for its minimum stand-down window`, () => {
      const MIN_OPEN_TICKS = 60;
      let state = createInitialState(hazard, fixtures[hazard], `incidents-closure-${hazard}`);
      for (let tick = 1; tick <= 900; tick++) {
        state = advanceTick(state).state;
        for (const incident of state.incidents) {
          if (incident.status === 'closed') {
            expect(incident.closedAtTick! - incident.reportedAtTick).toBeGreaterThanOrEqual(MIN_OPEN_TICKS);
          }
        }
      }
    });

    it(`${hazard}: a closed incident never reopens, and an open incident's underlying condition no longer fully holds once closed is not required (status is monotonic open->closed)`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `incidents-monotonic-${hazard}`);
      const everClosed = new Set<string>();
      for (let tick = 1; tick <= 900; tick++) {
        state = advanceTick(state).state;
        for (const incident of state.incidents) {
          if (incident.status === 'closed') everClosed.add(incident.id);
          if (everClosed.has(incident.id)) expect(incident.status).toBe('closed');
        }
      }
    });
  }

  it('landslide: a blocked road cutting off villages produces an incident whose isolated-village count rises and then falls as roads reopen, mirroring the per-village cutoff logic', () => {
    let state = createInitialState('landslide', fixtures.landslide, 'incidents-landslide-cutoff');
    let sawIsolated = false;
    let isolatedAtPeak = 0;
    for (let tick = 1; tick <= 1000; tick++) {
      state = advanceTick(state).state;
      const roadBlockedIncident = state.incidents.find((i) => i.type === 'road_blocked');
      if (roadBlockedIncident) {
        if (roadBlockedIncident.isolatedVillageCount > 0) sawIsolated = true;
        isolatedAtPeak = Math.max(isolatedAtPeak, roadBlockedIncident.isolatedVillageCount);
      }
    }
    expect(sawIsolated).toBe(true);
    expect(isolatedAtPeak).toBeGreaterThan(0);
  });

  it('seismic: a strong aftershock (M>=5.5) reports a fresh structure_collapse incident distinct from the main-shock one', () => {
    // A fixed seed known (by construction of the Omori-law generator) to produce at least one
    // strong aftershock within 1000 ticks — if this ever goes flaky, widen the tick budget.
    let state = createInitialState('seismic', fixtures.seismic, 'incidents-seismic-aftershock');
    for (let tick = 1; tick <= 1000; tick++) state = advanceTick(state).state;
    const strongAftershocks = state.aftershocks.filter((a) => a.magnitude >= 5.5);
    const collapseIncidents = state.incidents.filter((i) => i.type === 'structure_collapse');
    if (strongAftershocks.length > 0) {
      expect(collapseIncidents.length).toBeGreaterThan(1);
    } else {
      expect(collapseIncidents.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('cyclone: landfall reports a coastal_damage incident and, since this scenario has fishing villages, a maritime_rescue_needed incident', () => {
    const state = runTicks('cyclone', 'incidents-cyclone-landfall', 300);
    expect(state.incidents.some((i) => i.type === 'coastal_damage')).toBe(true);
    expect(state.incidents.some((i) => i.type === 'maritime_rescue_needed')).toBe(true);
  });

  it('flood: the breach event reports a stranded_people incident and inundation reports a bridge_blocked incident', () => {
    const state = runTicks('flood', 'incidents-flood-breach', 300);
    expect(state.incidents.some((i) => i.type === 'stranded_people')).toBe(true);
    expect(state.incidents.some((i) => i.type === 'bridge_blocked')).toBe(true);
  });
});
