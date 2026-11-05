import type { HazardMode, LatLng } from '@shared';
import { createInitialState, advanceTick, deriveKpis, type ScenarioBaseline, type SimulationState } from '@simulation';
import { useSimulationStore, type SimTickPayload } from '../store/simulationStore';

/**
 * Runs the exact same simulation core used server-side, entirely in the browser — for a static build
 * with no backend. Seeded from whatever `ScenarioBaseline`-shaped data the caller already has (e.g.
 * the last REST-fetched `ScenarioData`, minus `kpis`), so no server-only fixture files need bundling
 * into the client. Feeds the same `simulationStore` the live WebSocket path feeds, so every page reads
 * identically either way — the two delivery paths are interchangeable at the store boundary.
 */
function interpolate(path: LatLng[], t: number): LatLng {
  if (path.length < 2) return path[0] ?? [0, 0];
  const segCount = path.length - 1;
  const scaled = t * segCount;
  const segIndex = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - segIndex;
  const [lat1, lng1] = path[segIndex];
  const [lat2, lng2] = path[segIndex + 1];
  return [lat1 + (lat2 - lat1) * localT, lng1 + (lng2 - lng1) * localT];
}

export function startStaticEngine(hazard: HazardMode, baseline: ScenarioBaseline, seed: string): () => void {
  let state: SimulationState = createInitialState(hazard, baseline, seed);
  const moverProgress = new Map<string, number>();
  const applyPayload = useSimulationStore.getState().applyPayload;
  const setConnected = useSimulationStore.getState().setConnected;

  function moverPositions(): Record<string, LatLng> {
    const out: Record<string, LatLng> = {};
    for (const m of baseline.movingAssets) out[m.id] = interpolate(m.path, moverProgress.get(m.id) ?? 0);
    return out;
  }

  function broadcastState() {
    const payload: SimTickPayload = {
      tick: state.tick, at: state.at, kpis: deriveKpis(state), positions: moverPositions(),
      ndrfPositions: Object.fromEntries(state.ndrfTeams.map((t) => [t.id, t.pos])),
      paused: false, frozen: false, speed: 1,
    };
    applyPayload(hazard, payload);
  }

  setConnected(hazard, true);
  broadcastState();

  const timer = setInterval(() => {
    const result = advanceTick(state);
    state = result.state;
    for (const m of baseline.movingAssets) moverProgress.set(m.id, ((moverProgress.get(m.id) ?? 0) + 0.01) % 1);
    broadcastState();
  }, 1000);

  return () => { clearInterval(timer); setConnected(hazard, false); };
}
