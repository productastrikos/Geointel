import type { HazardMode } from '@shared';
import { createInitialState, advanceTick, deriveKpis, type ScenarioBaseline, type SimulationState } from '@simulation';
import { useSimulationStore, type SimTickPayload } from '../store/simulationStore';

/**
 * Runs the exact same simulation core used server-side, entirely in the browser — for a static build
 * with no backend. Seeded from whatever `ScenarioBaseline`-shaped data the caller already has (e.g.
 * the last REST-fetched `ScenarioData`, minus `kpis`), so no server-only fixture files need bundling
 * into the client. Feeds the same `simulationStore` the live WebSocket path feeds, so every page reads
 * identically either way — the two delivery paths are interchangeable at the store boundary. Mover and
 * NDRF-team positions come straight off `state` (advanced by the same `advanceTick`), so this never
 * re-implements the engine's own movement rules.
 */
export function startStaticEngine(hazard: HazardMode, baseline: ScenarioBaseline, seed: string): () => void {
  let state: SimulationState = createInitialState(hazard, baseline, seed);
  const applyPayload = useSimulationStore.getState().applyPayload;
  const setConnected = useSimulationStore.getState().setConnected;
  const setStaticState = useSimulationStore.getState().setStaticState;

  function broadcastState() {
    const payload: SimTickPayload = {
      tick: state.tick, at: state.at, kpis: deriveKpis(state),
      positions: Object.fromEntries(state.movers.map((m) => [m.id, m.pos])),
      ndrfPositions: Object.fromEntries(state.ndrfTeams.map((t) => [t.id, t.pos])),
      movers: state.movers.map((m) => ({
        id: m.id, kind: m.kind, name: m.name, path: m.path, pos: m.pos,
        destination: m.destination, legLabel: m.legLabel, stalled: m.stalled, etaMinutes: m.etaMinutes,
      })),
      alerts: state.alerts,
      incidents: state.incidents,
      assistanceRequests: state.assistanceRequests,
      demoMode: state.demoMode,
      paused: false, frozen: false, speed: 1,
    };
    applyPayload(hazard, payload);
    setStaticState(hazard, state);
  }

  setConnected(hazard, true);
  broadcastState();

  const timer = setInterval(() => {
    state = advanceTick(state).state;
    broadcastState();
  }, 1000);

  return () => { clearInterval(timer); setConnected(hazard, false); setStaticState(hazard, null); };
}
