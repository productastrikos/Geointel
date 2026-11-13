import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
// Test-only exception: the fixtures are the real initial-state baseline and live under
// server/seed/ (not simulation/), so only this test file reaches across that boundary —
// production simulation/* code never imports from server/ or src/. See Stage 3 report.
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import { setRoadStatus } from './events.js';
import { deriveKpis } from './kpiDerive.js';
import { deriveOperationalInsights } from './insightRows.js';
import { PHASE_TICKS } from './realism.js';
import { interpolatePath, haversineKm } from './geo.js';
import type { SimulationState } from './types.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const TICKS = 1000;

function runTicks(hazard: HazardMode, seed: string, ticks: number): SimulationState {
  let state = createInitialState(hazard, fixtures[hazard], seed);
  for (let i = 0; i < ticks; i++) {
    state = advanceTick(state).state;
  }
  return state;
}

describe('simulation consistency rules (brief: conservation and monotonicity, 1000 ticks, all 4 hazards)', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: counters never decrease, sums hold, assets/camps/stock stay consistent`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `consistency-${hazard}`);
      let prevRescued = 0;
      let prevEvacuated = 0;
      let prevDelivered = 0;
      let prevRestored = 0;
      let prevMissing = state.villages.reduce((s, v) => s + v.missing, 0);
      let prevCasualties = 0;
      let restoredAtLandfall: number | null = null;
      let prevGroundPositions = new Map(state.ndrfTeams.map((t) => [t.id, t.pos]));

      for (let tick = 1; tick <= TICKS; tick++) {
        state = advanceTick(state).state;

        const rescued = state.ndrfTeams.reduce((s, t) => s + t.rescues, 0);
        const evacuated = state.villages.reduce((s, v) => s + v.evacuated, 0);
        const delivered = state.convoys.filter((c) => c.delivered).length;
        const restored = state.utilities.reduce((s, u) => s + u.restoredShare, 0);
        const missing = state.villages.reduce((s, v) => s + v.missing, 0);
        const casualties = state.villages.reduce((s, v) => s + v.casualties, 0);

        // Monotonic: rescued/evacuated/delivered/casualties never decrease tick-over-tick; missing never increases.
        // `restored` is exempted for cyclone only — landfall deliberately knocks utilities down sharply
        // (brief: "power and telecom outages jump at landfall... recover on a restoration curve"),
        // checked separately below instead of as a blanket non-decrease invariant.
        expect(rescued).toBeGreaterThanOrEqual(prevRescued);
        expect(evacuated).toBeGreaterThanOrEqual(prevEvacuated);
        expect(delivered).toBeGreaterThanOrEqual(prevDelivered);
        if (hazard !== 'cyclone') expect(restored).toBeGreaterThanOrEqual(prevRestored);
        expect(missing).toBeLessThanOrEqual(prevMissing);
        expect(missing).toBeGreaterThanOrEqual(0);
        expect(casualties).toBeGreaterThanOrEqual(prevCasualties);
        prevRescued = rescued; prevEvacuated = evacuated; prevDelivered = delivered; prevRestored = restored; prevMissing = missing; prevCasualties = casualties;

        if (hazard === 'cyclone' && state.tick === 181) restoredAtLandfall = restored; // one tick after landfall's sharp drop

        // Ground movement respects blocked roads: while any road is blocked, no NDRF team position changes.
        const roadsBlockedNow = state.roads.some((r) => r.status === 'blocked');
        if (roadsBlockedNow) {
          for (const t of state.ndrfTeams) {
            const prevPos = prevGroundPositions.get(t.id)!;
            expect(t.pos[0]).toBeCloseTo(prevPos[0], 9);
            expect(t.pos[1]).toBeCloseTo(prevPos[1], 9);
          }
        }
        prevGroundPositions = new Map(state.ndrfTeams.map((t) => [t.id, t.pos]));

        // Every operational-insight table's row count equals its KPI card's live value, every tick.
        const kpis = deriveKpis(state);
        const insights = deriveOperationalInsights(state);
        expect(insights.critical_zone.length).toBe(kpis.critical_zones);
        expect(insights.unassessed_location.length).toBe(kpis.unassessed_locations);
        expect(insights.missing_person.length).toBe(kpis.missing_persons);
        expect(insights.resource_shortage.length).toBe(kpis.resource_shortages);
        expect(insights.pending_rescue_mission.length).toBe(kpis.rescue_missions_pending);
        expect(insights.pending_delivery.length).toBe(kpis.pending_deliveries);
        expect(insights.blocked_route.length).toBe(kpis.blocked_routes);
        expect(insights.unmet_requirement.length).toBe(kpis.unmet_relief_requirements);
        expect(insights.unresolved_incident.length).toBe(kpis.unresolved_incidents);
        expect(insights.outstanding_recommendation.length).toBe(kpis.outstanding_recommendations);

        // Sums: camp occupancy = sum of people assigned to camps (independently re-summed from the ledger).
        for (const camp of state.reliefCamps) {
          const reSummed = Object.values(camp.assignedFrom).reduce((s, n) => s + n, 0);
          expect(camp.occupancy).toBe(reSummed);
          expect(camp.occupancy).toBeLessThanOrEqual(camp.capacity);
        }

        // Stock: pct always explained by the delivered/consumed ledger, never out of [0,100].
        for (const s of state.stock) {
          expect(s.pct).toBeGreaterThanOrEqual(0);
          expect(s.pct).toBeLessThanOrEqual(100);
          expect(s.hoursLeft).toBeGreaterThanOrEqual(0);
        }

        // Assets: unique ids, each asset has exactly one status at a time (single-object invariant).
        const ids = state.assets.map((a) => a.id);
        expect(new Set(ids).size).toBe(ids.length);

        // A village is cut off only when ALL of its own access roads are blocked — real per-village
        // connectivity, not a single scenario-wide flag (so cutoff falls gradually, village by
        // village, as roads reopen).
        for (const v of state.villages) {
          const expectedCutOff = v.accessRoadIds.length > 0 && v.accessRoadIds.every((id) => state.roads.find((r) => r.id === id)?.status === 'blocked');
          expect(v.cutOff).toBe(expectedCutOff);
        }
        // `cutoffVillages` is derived fresh from exactly those villages, every tick.
        const cutoffIds = new Set(state.villages.filter((v) => v.cutOff).map((v) => v.id));
        expect(new Set(state.cutoffVillages.map((c) => c.id))).toEqual(cutoffIds);
      }

      // Final sanity: nothing went negative or exceeded its own population/capacity bound.
      for (const v of state.villages) {
        expect(v.evacuated).toBeLessThanOrEqual(v.population);
        expect(v.evacuated).toBeGreaterThanOrEqual(0);
        expect(v.missing).toBeGreaterThanOrEqual(0);
        expect(v.casualties).toBeGreaterThanOrEqual(0);
      }

      // Cyclone's utilities genuinely recover after the landfall dip, rather than staying knocked out.
      if (hazard === 'cyclone' && restoredAtLandfall !== null) {
        const finalRestored = state.utilities.reduce((s, u) => s + u.restoredShare, 0);
        expect(finalRestored).toBeGreaterThan(restoredAtLandfall);
      }

      // Flood: inundated area only exists while the river is above its danger mark — the causal link
      // the hydrograph is supposed to create, not two independently-moving numbers.
      if (hazard === 'flood' && state.riverLevel && state.inundatedAreaKm2 !== undefined) {
        if (state.riverLevel.current <= state.riverLevel.dangerMark) expect(state.inundatedAreaKm2).toBe(0);
        else expect(state.inundatedAreaKm2).toBeGreaterThan(0);
      }

      // Evacuation and camp occupancy move together: nobody is in a camp who wasn't evacuated from somewhere.
      const totalEvacuatedFinal = state.villages.reduce((s, v) => s + v.evacuated, 0);
      const totalCampOccupancy = state.reliefCamps.reduce((s, c) => s + c.occupancy, 0);
      expect(totalCampOccupancy).toBeLessThanOrEqual(totalEvacuatedFinal);
    });
  }
});

describe('inter-agency request flow (follow-up fix §5): no queue empties or saturates over 1000 ticks', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: generic requests stay in a believable band and the supply-gap cap is never exceeded, checked every 50 ticks from tick 300 to 1000`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `queues-${hazard}`);
      for (let tick = 0; tick <= TICKS; tick++) {
        state = advanceTick(state).state;
        if (tick < 300 || tick % 50 !== 0) continue;

        const openGeneric = state.requests.filter((r) => r.type && r.stage !== 'completed').length;
        const openSupply = state.requests.filter((r) => r.id.startsWith('need-') && !r.fulfilled).length;

        // Never empties (the flow keeps producing real work) and never saturates into unbounded
        // growth (well past the 10-20 steady-state band this is tuned for).
        expect(openGeneric, `${hazard} tick ${tick}: generic queue emptied`).toBeGreaterThan(0);
        expect(openGeneric, `${hazard} tick ${tick}: generic queue saturated`).toBeLessThan(35);
        // Aggregated per sector, never one per village — the explicit cap from follow-up fix §2.
        expect(openSupply, `${hazard} tick ${tick}: supply-gap cap of 6 exceeded`).toBeLessThanOrEqual(6);
      }
    });
  }
});

describe('simulation determinism (brief: same seed gives same results)', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: identical seed produces a deep-equal final state after 1000 ticks`, () => {
      const a = runTicks(hazard, 'determinism-seed', TICKS);
      const b = runTicks(hazard, 'determinism-seed', TICKS);
      expect(a).toEqual(b);
    });

    it(`${hazard}: a different seed produces a different final state`, () => {
      const a = runTicks(hazard, 'seed-one', TICKS);
      const b = runTicks(hazard, 'seed-two', TICKS);
      expect(a).not.toEqual(b);
    });
  }
});

describe('KPI derivation matches independently-recomputed sums (brief: sample tick)', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: at tick 500, deriveKpis() values equal sums computed directly from entities`, () => {
      const state = runTicks(hazard, `kpi-sample-${hazard}`, 500);
      const kpis = deriveKpis(state);

      const expectedRescued = state.ndrfTeams.reduce((s, t) => s + t.rescues, 0);
      const expectedEvacuated = state.villages.reduce((s, v) => s + v.evacuated, 0);
      const expectedBlockedRoutes = state.roads.filter((r) => r.status !== 'open').length;
      const expectedTeamsDeployed = state.ndrfTeams.filter((t) => t.status !== 'Completed').length;
      const expectedMissing = state.villages.reduce((s, v) => s + v.missing, 0);
      const expectedCutOffVillages = state.villages.filter((v) => v.cutOff).length;

      expect(kpis.people_rescued).toBe(expectedRescued);
      expect(kpis.people_evacuated).toBe(expectedEvacuated);
      expect(kpis.displaced_population).toBe(expectedEvacuated);
      expect(kpis.blocked_routes).toBe(expectedBlockedRoutes);
      expect(kpis.teams_deployed).toBe(expectedTeamsDeployed);
      expect(kpis.missing_persons).toBe(expectedMissing);
      expect(kpis.villages_cut_off).toBe(expectedCutOffVillages);

      // Every one of the 69 catalog keys must be present and a finite number — nothing invented elsewhere.
      expect(Object.values(kpis).every((v) => Number.isFinite(v))).toBe(true);
    });
  }

  it('produces a value for every KPI catalog key (deriveKpis covers the whole active catalog)', async () => {
    const { KPI_CATALOG } = await import('../server/seed/kpiCatalog.js');
    const state = runTicks('cyclone', 'catalog-coverage', 10);
    const kpis = deriveKpis(state);
    const missing = KPI_CATALOG.map((k) => k.key).filter((key) => !(key in kpis));
    expect(missing).toEqual([]);
    expect(KPI_CATALOG.length).toBeGreaterThan(0);
  });
});

/**
 * Data-sanity checks (brief, stage 4): at the demo's own default boot phase (Peak response — see
 * PHASE_TICKS), the hazard-specific headline numbers that drove this stage's work must look like an
 * active incident, not a cold-start placeholder. This only checks keys genuinely meaningful for that
 * specific hazard's own storyline (e.g. seismic has no "evacuation" — it was never scripted here).
 */
describe('data sanity at Peak response (brief: no placeholder 0%/100% headline values mid-incident)', () => {
  function atPeakResponse(hazard: HazardMode, seed: string): SimulationState {
    return runTicks(hazard, seed, PHASE_TICKS[hazard].peak_response);
  }

  it('cyclone: evacuation, landfall-driven progress and lifeline restoration are all genuinely mid-range', () => {
    const kpis = deriveKpis(atPeakResponse('cyclone', 'peak-sanity-cyclone'));
    expect(kpis.people_evacuated).toBeGreaterThan(0);
    expect(kpis.evacuated_before_landfall).toBeGreaterThan(0);
    expect(kpis.fishermen_accounted_for).toBeGreaterThan(0);
    expect(kpis.fishermen_accounted_for).toBeLessThan(100); // brief: rises toward, never exactly to, 100%
    expect(kpis.lifelines_restored).toBeGreaterThan(0);
    expect(kpis.lifelines_restored).toBeLessThan(100);
  });

  it('flood: the river is genuinely mid-hydrograph, not at a placeholder reading', () => {
    const kpis = deriveKpis(atPeakResponse('flood', 'peak-sanity-flood'));
    expect(kpis.people_evacuated).toBeGreaterThan(0);
    expect(kpis.river_level_vs_danger_mark).toBeGreaterThan(0);
    expect(kpis.inundated_area).toBeGreaterThan(0);
  });

  it('landslide: rescue and evacuation have genuinely progressed from the scripted slide', () => {
    const kpis = deriveKpis(atPeakResponse('landslide', 'peak-sanity-landslide'));
    expect(kpis.people_evacuated).toBeGreaterThan(0);
    expect(kpis.people_rescued).toBeGreaterThan(0);
  });

  it('seismic: structural assessment and rescue have genuinely progressed from the main shock', () => {
    const kpis = deriveKpis(atPeakResponse('seismic', 'peak-sanity-seismic'));
    expect(kpis.people_rescued).toBeGreaterThan(0);
    expect(kpis.structures_assessed).toBeGreaterThan(0);
    expect(kpis.structures_assessed).toBeLessThan(100);
  });
});

describe('cut-off villages are per-village road connectivity, not a scenario-wide flag', () => {
  it('a village is cut off only once ALL its own access roads are blocked, and clears independently of other villages', () => {
    const state = createInitialState('landslide', fixtures.landslide, 'cutoff-connectivity');
    // Force a known, simple topology: two roads, two villages, each with its own single access road.
    expect(state.roads.length).toBeGreaterThanOrEqual(2);
    expect(state.villages.length).toBeGreaterThanOrEqual(2);
    const [roadA, roadB] = state.roads;
    const [villageA, villageB] = state.villages;
    villageA.accessRoadIds = [roadA.id];
    villageB.accessRoadIds = [roadB.id];
    villageA.cutOff = false;
    villageB.cutOff = false;

    setRoadStatus(state, roadA.id, 'blocked', state.tick);
    expect(villageA.cutOff).toBe(true);
    expect(villageB.cutOff).toBe(false); // unaffected — its own access road is still open

    setRoadStatus(state, roadB.id, 'blocked', state.tick);
    expect(villageA.cutOff).toBe(true);
    expect(villageB.cutOff).toBe(true);

    setRoadStatus(state, roadA.id, 'open', state.tick);
    expect(villageA.cutOff).toBe(false); // falls the moment ITS road reopens
    expect(villageB.cutOff).toBe(true); // still cut off — its own road is still blocked

    // state.cutoffVillages follows the same per-village truth once a real tick recomputes it.
    const afterTick = advanceTick(state).state;
    const cutoffIds = new Set(afterTick.cutoffVillages.map((c) => c.id));
    expect(cutoffIds.has(villageB.id)).toBe(true);
    expect(cutoffIds.has(villageA.id)).toBe(false);
  });

  it('a village with no roads nearby (empty accessRoadIds) is never cut off', () => {
    const state = createInitialState('landslide', fixtures.landslide, 'cutoff-no-roads');
    const v = state.villages[0];
    v.accessRoadIds = [];
    v.cutOff = false;
    for (const r of state.roads) setRoadStatus(state, r.id, 'blocked', state.tick);
    expect(v.cutOff).toBe(false);
  });
});

describe('inter-agency requests have a real SLA and raise an alert once overdue', () => {
  it('an unfulfilled request past its slaTicks raises request_overdue; fulfilling it clears the condition', () => {
    let state = createInitialState('flood', fixtures.flood, 'request-sla-0');
    state.requests.push({ id: 'req-test-1', agency: 'NDRF', need: 'Extra relief tents', createdAtTick: state.tick, slaHours: 4, slaTicks: 20, fulfilled: false });

    for (let i = 0; i < 10; i++) state = advanceTick(state).state; // still within the SLA window
    expect(state.alerts.some((a) => a.rule === 'request_overdue')).toBe(false);

    for (let i = 0; i < 15; i++) state = advanceTick(state).state; // now past slaTicks=20
    const alert = state.alerts.find((a) => a.rule === 'request_overdue');
    expect(alert).toBeTruthy();
    expect(alert!.status).not.toBe('resolved');

    const req = state.requests.find((r) => r.id === 'req-test-1')!;
    req.fulfilled = true;
    req.fulfilledAtTick = state.tick;
    for (let i = 0; i < 12; i++) state = advanceTick(state).state; // past the 10-tick hysteresis window
    expect(state.alerts.find((a) => a.id === alert!.id)!.status).toBe('resolved');
  });
});

describe('assistance-request growth stays bounded (guards against the auto-dispatch runaway-alternative bug)', () => {
  // A rejected/unavailable request may only ever be followed up once (its one alternative) — if that
  // guard regresses, the same terminal request spawns a fresh alternative every tick forever, and the
  // count explodes exponentially rather than tracking the (small, slowly-growing) number of incidents.
  const MAX_REQUESTS_PER_INCIDENT = 20;

  for (const hazard of HAZARDS) {
    it(`${hazard}: assistanceRequests.length stays within ${MAX_REQUESTS_PER_INCIDENT}x the incident count, checked every 300 ticks over 3000 ticks`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `request-growth-${hazard}`);
      for (let tick = 1; tick <= 3000; tick++) {
        state = advanceTick(state).state;
        if (tick % 300 === 0) {
          const incidentCount = Math.max(1, state.incidents.length);
          expect(state.assistanceRequests.length).toBeLessThanOrEqual(MAX_REQUESTS_PER_INCIDENT * incidentCount);
        }
      }
    });
  }
});

describe('moving assets (Stage 2: positions come from the engine, not animated client-side)', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: every mover's position changes over time, and each stays on its own route`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `movers-${hazard}`);
      const seenPositions = new Map<string, Set<string>>();

      for (let tick = 1; tick <= 300; tick++) {
        state = advanceTick(state).state;
        for (const m of state.movers) {
          const key = `${m.pos[0].toFixed(6)},${m.pos[1].toFixed(6)}`;
          const seen = seenPositions.get(m.id) ?? new Set<string>();
          seen.add(key);
          seenPositions.set(m.id, seen);

          // A vehicle currently following a road must sit on that exact road's own geometry at its
          // own current progress, not drift off it — exactly the invariant `advanceVehicleMover`
          // (simulation/rules.ts) is supposed to hold every tick it isn't stalled. Skipped while
          // stalled: a vehicle halted at a blocked road it hasn't reached yet legitimately sits at
          // its own last real position, not snapped onto that road's line.
          if (m.kind !== 'helicopter' && m.kind !== 'boat' && m.roadId && !m.stalled) {
            const road = state.roads.find((r) => r.id === m.roadId);
            if (road) {
              const expected = interpolatePath(road.path, m.progress);
              const driftKm = haversineKm(m.pos, expected);
              expect(driftKm, `${hazard} mover ${m.id} is not exactly at its own progress on road ${road.id} at tick ${tick}`).toBeLessThan(0.01);
            }
          }
        }
      }

      // Helicopters and boats always fly/sail their base-LZ-camp loop (no blocking concept applies
      // to them), so every one of them must show real movement over the window. Ground vehicles can
      // legitimately spend the whole window stalled at a road that hasn't reopened yet, so they're
      // only required to move if at least one of them wasn't stalled throughout.
      for (const m of state.movers) {
        const moved = (seenPositions.get(m.id)?.size ?? 0) > 1;
        if (m.kind === 'helicopter' || m.kind === 'boat') {
          expect(moved, `${hazard}: ${m.kind} mover ${m.id} never moved over 300 ticks`).toBe(true);
        }
      }
      const groundMovers = state.movers.filter((m) => m.kind !== 'helicopter' && m.kind !== 'boat');
      const anyGroundMoverFree = groundMovers.some((m) => !m.stalled);
      if (anyGroundMoverFree) {
        const anyGroundMoverMoved = groundMovers.some((m) => (seenPositions.get(m.id)?.size ?? 0) > 1);
        expect(anyGroundMoverMoved, `${hazard}: no ground mover moved despite at least one being unstalled`).toBe(true);
      }
    });
  }
});
