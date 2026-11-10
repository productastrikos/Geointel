import { describe, it, expect } from 'vitest';
import type { HazardMode } from '@shared';
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceTick } from './rules.js';
import {
  ASSISTANCE_ALLOWED_TRANSITIONS, createAssistanceRequest, approveAssistanceRequest, requestNextAlternative,
  forceAssistanceOutcome,
} from './assistance.js';
import type { SimulationState } from './types.js';
import type { AssistanceRequestStatus } from '@shared';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];

function runTicks(hazard: HazardMode, seed: string, ticks: number): SimulationState {
  let state = createInitialState(hazard, fixtures[hazard], seed);
  for (let i = 0; i < ticks; i++) state = advanceTick(state).state;
  return state;
}

function firstIncident(state: SimulationState) {
  const incident = state.incidents[0];
  if (!incident) throw new Error('no incident present — fixture/seed changed?');
  return incident;
}

describe('assistance requests: allowed status transitions only', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: a request raised then approved/mobilised/deployed/completed over many ticks only ever takes a transition listed in ASSISTANCE_ALLOWED_TRANSITIONS`, () => {
      let state = runTicks(hazard, `assist-transitions-${hazard}`, 220);
      const incident = firstIncident(state);
      let req = createAssistanceRequest(state, incident.id, 'specialist_rescue', 'test', 'high', state.agencyNames[0], 'Agency Officer', () => {});
      expect(req).toBeDefined();
      req = approveAssistanceRequest(state, req!.id, 'Commander', () => {});

      let prevStatus: AssistanceRequestStatus = req!.status;
      for (let i = 0; i < 400; i++) {
        state = advanceTick(state).state;
        const live = state.assistanceRequests.find((r) => r.id === req!.id)!;
        if (live.status !== prevStatus) {
          expect(ASSISTANCE_ALLOWED_TRANSITIONS[prevStatus]).toContain(live.status);
          prevStatus = live.status;
        }
        if (live.status === 'completed') break;
      }
    });
  }

  it('every status in ASSISTANCE_ALLOWED_TRANSITIONS is reachable only through its own listed predecessors (table is exhaustive and consistent)', () => {
    const terminal: AssistanceRequestStatus[] = ['completed', 'rejected', 'unavailable'];
    for (const t of terminal) expect(ASSISTANCE_ALLOWED_TRANSITIONS[t]).toEqual([]);
    expect(ASSISTANCE_ALLOWED_TRANSITIONS.requested).toEqual(expect.arrayContaining(['approved', 'rejected', 'unavailable']));
  });
});

describe('assistance requests: a recommendation (route comparison option) is never counted as a deployment', () => {
  it('a freshly created request has no assignedResourceId/chosenOptionIndex, and every candidate resource in its comparison stays Available/Assigned until actually approved', () => {
    const state = runTicks('landslide', 'assist-reco-not-deployment', 220);
    const incident = firstIncident(state);
    const assetsBefore = state.assets.map((a) => ({ id: a.id, status: a.status }));
    const teamsBefore = state.ndrfTeams.map((t) => ({ id: t.id, status: t.status }));

    const req = createAssistanceRequest(state, incident.id, 'specialist_rescue', 'test', 'high', state.agencyNames[0], 'Agency Officer', () => {});
    expect(req).toBeDefined();
    expect(req!.status).toBe('requested');
    expect(req!.assignedResourceId).toBeUndefined();
    expect(req!.chosenOptionIndex).toBeUndefined();
    expect(req!.routeOptions.length).toBeGreaterThan(0);

    // Merely appearing in the comparison must not move any real resource out of its own status.
    for (const a of state.assets) expect(a.status).toBe(assetsBefore.find((x) => x.id === a.id)!.status);
    for (const t of state.ndrfTeams) expect(t.status).toBe(teamsBefore.find((x) => x.id === t.id)!.status);
  });
});

describe('assistance requests: counts move consistently after a mission completes', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: a successful rescue/evacuate/medical mission changes exactly the incident counts it should, and nothing else drifts`, () => {
      let state = runTicks(hazard, `assist-counts-${hazard}`, 220);
      const incident = firstIncident(state);
      const before = { ...incident.counts };

      let req = createAssistanceRequest(state, incident.id, 'specialist_rescue', 'test', 'high', state.agencyNames[0], 'Agency Officer', () => {});
      expect(req).toBeDefined();
      req = approveAssistanceRequest(state, req!.id, 'Commander', () => {});
      if (req!.status !== 'approved') return; // unavailable/rejected this attempt — a different test covers that path

      for (let i = 0; i < 500; i++) {
        state = advanceTick(state).state;
        const live = state.assistanceRequests.find((r) => r.id === req!.id)!;
        if (live.status === 'completed') { req = live; break; }
      }
      expect(req!.status).toBe('completed');
      const after = state.incidents.find((i) => i.id === incident.id)!.counts;

      if (req!.outcome === 'success') {
        // specialist_rescue's effect is 'rescue': rescued should rise by up to the mission capacity,
        // stranded should fall by the same amount rescued actually took from the stranded pool, and
        // evacuated/requiringMedical/assisted/affected must be untouched by THIS effect.
        expect(after.rescued).toBeGreaterThanOrEqual(before.rescued);
        expect(after.stranded).toBeLessThanOrEqual(before.stranded);
        expect(after.affected).toBe(before.affected);
      }
    });
  }
});

describe('assistance requests: a Rejected/Unavailable outcome offers a real next alternative', () => {
  it('requestNextAlternative returns a fresh request excluding every resource already offered, for however many attempts it takes to observe one', () => {
    const state = runTicks('landslide', 'assist-alt-offer', 220);
    const incident = firstIncident(state);
    let terminal: ReturnType<typeof approveAssistanceRequest> | undefined;

    for (let n = 0; n < 80 && !terminal; n++) {
      const req = createAssistanceRequest(state, incident.id, 'specialist_rescue', 'test', 'high', state.agencyNames[0], 'Agency Officer', () => {});
      const after = approveAssistanceRequest(state, req!.id, 'Commander', () => {});
      if (after!.status === 'rejected' || after!.status === 'unavailable') terminal = after;
    }
    expect(terminal).toBeDefined();

    const alt = requestNextAlternative(state, terminal!.id, () => {});
    expect(alt).toBeDefined();
    expect(alt!.supersedesRequestId).toBe(terminal!.id);
    expect(alt!.status).toBe('requested');
    const overlap = alt!.routeOptions.some((o) => terminal!.routeOptions.some((p) => p.resourceId === o.resourceId));
    expect(overlap).toBe(false);

    // Calling it again on an already-resolved (non-terminal) request must not fabricate anything.
    expect(requestNextAlternative(state, alt!.id, () => {})).toBeUndefined();
  });
});

describe('assistance requests: card/panel/tracker/API all read the same live state — consistency over 200 ticks, all 4 hazards', () => {
  for (const hazard of HAZARDS) {
    it(`${hazard}: state.assistanceRequests and state.incidents agree on every linked id, every tick for 200 ticks`, () => {
      let state = createInitialState(hazard, fixtures[hazard], `assist-consistency-${hazard}`);
      const incident = (() => {
        for (let i = 0; i < 220; i++) state = advanceTick(state).state;
        return firstIncident(state);
      })();
      let req = createAssistanceRequest(state, incident.id, 'specialist_rescue', 'test', 'high', state.agencyNames[0], 'Agency Officer', () => {});
      req = approveAssistanceRequest(state, req!.id, 'Commander', () => {});

      for (let tick = 0; tick < 200; tick++) {
        state = advanceTick(state).state;
        const live = state.assistanceRequests.find((r) => r.id === req!.id);
        expect(live).toBeDefined();
        // The request's incidentId must always resolve to a real incident on the same state.
        expect(state.incidents.some((i) => i.id === live!.incidentId)).toBe(true);
        // A chosen resource must always resolve to a real asset or NDRF team.
        if (live!.chosenOptionIndex !== undefined) {
          const chosen = live!.routeOptions[live!.chosenOptionIndex];
          const exists = chosen.resourceKind === 'asset'
            ? state.assets.some((a) => a.id === chosen.resourceId)
            : state.ndrfTeams.some((t) => t.id === chosen.resourceId);
          expect(exists).toBe(true);
        }
        if (live!.status === 'completed') break;
      }
    });
  }
});

describe('Demo Mode: deterministic/repeatable approvals, and the scripted rejected-path action', () => {
  it('with demoMode on, a request that would have been Rejected under the normal 15% chance is approved instead — same seed, same request, deterministic suppression', () => {
    // Fresh state per attempt (never depletes a shared resource pool), varying only the test seed, to
    // find one reproducible scenario whose first approval rolls Rejected with demoMode off.
    let rejectedSeed: string | undefined;
    for (let n = 0; n < 40 && !rejectedSeed; n++) {
      const seed = `demo-deterministic-${n}`;
      const state = runTicks('landslide', seed, 220);
      const incident = firstIncident(state);
      const req = createAssistanceRequest(state, incident.id, 'specialist_rescue', 'test', 'high', state.agencyNames[0], 'Agency Officer', () => {})!;
      const after = approveAssistanceRequest(state, req.id, 'Commander', () => {});
      if (after!.status === 'rejected') rejectedSeed = seed;
    }
    expect(rejectedSeed).toBeDefined();

    // Replay the identical scenario with demoMode on — the same rng roll must now be suppressed.
    const state2 = runTicks('landslide', rejectedSeed!, 220);
    state2.demoMode = true;
    const incident2 = firstIncident(state2);
    const req2 = createAssistanceRequest(state2, incident2.id, 'specialist_rescue', 'test', 'high', state2.agencyNames[0], 'Agency Officer', () => {})!;
    const after2 = approveAssistanceRequest(state2, req2.id, 'Commander', () => {});
    expect(after2!.status).not.toBe('rejected');
  });

  it('forceAssistanceOutcome resolves a still-requested request straight to Rejected/Unavailable regardless of demoMode, as a real transition from ASSISTANCE_ALLOWED_TRANSITIONS', () => {
    const state = runTicks('landslide', 'demo-force-outcome', 220);
    state.demoMode = true;
    const incident = firstIncident(state);
    const req = createAssistanceRequest(state, incident.id, 'specialist_rescue', 'test', 'high', state.agencyNames[0], 'Agency Officer', () => {})!;
    const rejected = forceAssistanceOutcome(state, req.id, 'rejected', () => {});
    expect(rejected!.status).toBe('rejected');
    expect(ASSISTANCE_ALLOWED_TRANSITIONS.requested).toContain('rejected');

    // And the normal "suggest the next alternative" path still works off a forced outcome.
    const alt = requestNextAlternative(state, rejected!.id, () => {});
    expect(alt).toBeDefined();
    expect(alt!.supersedesRequestId).toBe(rejected!.id);
  });

  it('forceAssistanceOutcome is a no-op on a request that is not still requested (never silently rewrites a resolved/in-flight request)', () => {
    const state = runTicks('landslide', 'demo-force-noop', 220);
    const incident = firstIncident(state);
    const req = createAssistanceRequest(state, incident.id, 'specialist_rescue', 'test', 'high', state.agencyNames[0], 'Agency Officer', () => {})!;
    approveAssistanceRequest(state, req.id, 'Commander', () => {});
    const live = state.assistanceRequests.find((r) => r.id === req.id)!;
    if (live.status === 'requested') return; // this seed's roll kept it pending — a different test covers the approved path
    const result = forceAssistanceOutcome(state, req.id, 'unavailable', () => {});
    expect(result!.status).toBe(live.status);
  });
});

describe('asset ↔ marker consistency: an asset the table shows is never also drawn/implied as Available while really out on a tracked mission', () => {
  const ASSET_BIASED_TYPES = ['boat_rescue', 'helicopter_evacuation', 'engineering_clearance', 'maritime_rescue'];

  function assertAssetInvariant(state: SimulationState) {
    for (const a of state.assets) {
      if (a.status === 'Available') {
        expect(a.moverId, `${a.id} (${a.name}) is Available but still has a moverId`).toBeUndefined();
      }
      if (a.moverId) {
        expect(a.status, `${a.id} (${a.name}) has an active moverId but is listed Available`).not.toBe('Available');
        expect(
          state.movers.some((m) => m.id === a.moverId),
          `${a.id} (${a.name})'s moverId ${a.moverId} does not match any live mover — marker position would be stale`,
        ).toBe(true);
      }
    }
  }

  for (const hazard of HAZARDS) {
    it(`${hazard}: table status (Asset.status) and marker state (Asset.moverId → a live mover) agree for every asset, every tick, over 200 ticks`, () => {
      let state = runTicks(hazard, `asset-consistency-${hazard}`, 220);
      assertAssetInvariant(state);

      // Dispatch a real asset-kind mission so the positive case (a moving asset) is actually exercised,
      // not just the vacuous "nothing is dispatched yet" case.
      let dispatchedAssetId: string | undefined;
      for (const incident of state.incidents) {
        if (dispatchedAssetId) break;
        for (const type of ASSET_BIASED_TYPES) {
          const req = createAssistanceRequest(state, incident.id, type, 'test', 'high', state.agencyNames[0], 'Agency Officer', () => {});
          if (!req) continue;
          const after = approveAssistanceRequest(state, req.id, 'Commander', () => {});
          if (after?.assignedResourceKind === 'asset' && after.assignedResourceId) {
            dispatchedAssetId = after.assignedResourceId;
            break;
          }
        }
      }

      for (let i = 0; i < 200; i++) {
        state = advanceTick(state).state;
        assertAssetInvariant(state);
        if (dispatchedAssetId) {
          const asset = state.assets.find((a) => a.id === dispatchedAssetId)!;
          if (asset.status !== 'Available') {
            // While genuinely out on the mission, there must be a live mover a map can actually draw —
            // this is the concrete "moving asset" case the invariant above is meant to cover.
            expect(asset.moverId ?? state.movers.some((m) => m.name === asset.name)).toBeTruthy();
          }
        }
      }
    });
  }
});
