import { create } from 'zustand';
import type { HazardMode, LatLng, AlertRecord, IncidentRecord, AssistanceRequest, MovingAsset } from '@shared';
import type { SimulationState } from '@simulation';
import type { KpiHistoryEntry } from '../lib/kpiTrend';
import { isFeedEvent } from '../lib/eventLabels';

export interface SimEvent {
  tick: number;
  at: string;
  kind: string;
  entityType: string;
  entityId?: string;
  data: Record<string, unknown>;
}

export interface HazardSimState {
  tick: number;
  at: string;
  kpis: Record<string, number>;
  /** Rolling tick history of `kpis`, oldest first, capped to comfortably cover the ~60-tick live
   * trend lookback (`liveTrendFor` in `lib/kpiTrend.ts`) — the client's own source for "what was
   * this KPI ~60 ticks ago," independent of the server's much less frequent persisted snapshots. */
  kpiHistory: KpiHistoryEntry[];
  positions: Record<string, LatLng>;
  ndrfPositions: Record<string, LatLng>;
  /** Full live mover state (position, destination, leg label, stalled) — engine-computed every tick,
   * never animated client-side (brief: "positions must come from the engine... not animated
   * separately in the browser"). */
  movers: MovingAsset[];
  paused: boolean;
  frozen: boolean;
  speed: 0.1 | 0.25 | 1 | 4;
  connected: boolean;
  events: SimEvent[];
  /** Rolling buffer of the most recent feed-worthy events (key milestones + ambient observations), oldest
   * first — what the live "What is happening" panel shows. `events` above is only the latest tick's. */
  feed: SimEvent[];
  alerts: AlertRecord[];
  incidents: IncidentRecord[];
  assistanceRequests: AssistanceRequest[];
  demoMode: boolean;
}

const FEED_MAX_ENTRIES = 60;

/** Comfortably more than `LIVE_TREND_LOOKBACK_TICKS` worth of entries, even at the fastest 60x speed
 * where one WS message can advance many ticks at once — bounds memory without starving the lookback. */
const KPI_HISTORY_MAX_ENTRIES = 240;

export type SimTickPayload = Omit<HazardSimState, 'connected' | 'events' | 'feed' | 'alerts' | 'incidents' | 'assistanceRequests' | 'kpiHistory'> & {
  events?: SimEvent[]; alerts?: AlertRecord[]; incidents?: IncidentRecord[]; assistanceRequests?: AssistanceRequest[];
};

function emptyState(): HazardSimState {
  return {
    tick: 0, at: '', kpis: {}, kpiHistory: [], positions: {}, ndrfPositions: {}, movers: [], paused: false, frozen: false, speed: 1,
    connected: false, events: [], feed: [], alerts: [], incidents: [], assistanceRequests: [], demoMode: false,
  };
}

interface SimulationStoreShape {
  byHazard: Partial<Record<HazardMode, HazardSimState>>;
  applyPayload: (hazard: HazardMode, payload: SimTickPayload) => void;
  /** Restart at Peak response / Jump to phase (brief follow-up §2) rebuilds the engine at a lower
   * tick than whatever this client had last seen — wipes this hazard's accumulated kpiHistory/events
   * so the next 'tick' message starts a clean, monotonic history instead of appending a lower tick
   * after a higher one (which broke the live trend lookback) or showing a stale event list. */
  resetHazardState: (hazard: HazardMode) => void;
  setConnected: (hazard: HazardMode, connected: boolean) => void;
  applyAlertUpdate: (hazard: HazardMode, alert: AlertRecord) => void;
  applyAssistanceUpdate: (hazard: HazardMode, request: AssistanceRequest) => void;
  seedFromScenario: (hazard: HazardMode, seed: { liveAlerts?: AlertRecord[]; liveIncidents?: IncidentRecord[]; assistanceRequests?: AssistanceRequest[] }) => void;
  /** The browser-only static engine's own live `SimulationState` (see `src/simulation/staticRunner.ts`)
   * — set only while that fallback is running, cleared once the real WS reconnects. Lets anything
   * that would otherwise need a REST call (`useOperationalInsights`) compute straight off local state
   * instead of hitting a server that isn't there. Not part of `HazardSimState`: that's the WS wire
   * shape every page already reads; this is the full engine object, read by very few call sites. */
  staticState: Partial<Record<HazardMode, SimulationState>>;
  setStaticState: (hazard: HazardMode, state: SimulationState | null) => void;
}

/**
 * The one client store every page reads live simulation data from (via the selectors below), fed by
 * `useLiveUpdates`'s single WebSocket connection per hazard. Both the connect-time `snapshot` message
 * and every ongoing per-second `tick` message share the same payload shape, so both apply identically.
 */
export const useSimulationStore = create<SimulationStoreShape>((set) => ({
  byHazard: {},
  staticState: {},
  setStaticState: (hazard, state) =>
    set((s) => ({ staticState: { ...s.staticState, [hazard]: state ?? undefined } })),
  applyPayload: (hazard, payload) =>
    set((s) => {
      const prev = s.byHazard[hazard] ?? emptyState();
      const hasNewTick = payload.kpis && payload.tick !== prev.tick;
      const kpiHistory = hasNewTick
        ? [...prev.kpiHistory, { tick: payload.tick, kpis: payload.kpis }].slice(-KPI_HISTORY_MAX_ENTRIES)
        : prev.kpiHistory;
      const fresh = (payload.events ?? []).filter(isFeedEvent);
      const feed = fresh.length > 0 ? [...prev.feed, ...fresh].slice(-FEED_MAX_ENTRIES) : prev.feed;
      return {
        byHazard: {
          ...s.byHazard,
          [hazard]: {
            ...prev, ...payload, kpiHistory, feed, events: payload.events ?? [], alerts: payload.alerts ?? prev.alerts,
            incidents: payload.incidents ?? prev.incidents, assistanceRequests: payload.assistanceRequests ?? prev.assistanceRequests,
            connected: true,
          },
        },
      };
    }),
  setConnected: (hazard, connected) =>
    set((s) => ({ byHazard: { ...s.byHazard, [hazard]: { ...(s.byHazard[hazard] ?? emptyState()), connected } } })),
  resetHazardState: (hazard) =>
    set((s) => ({ byHazard: { ...s.byHazard, [hazard]: { ...emptyState(), connected: s.byHazard[hazard]?.connected ?? false } } })),
  // A discrete 'alert.updated' message (acknowledge/assign/escalate/resolve/snooze) — applied
  // immediately rather than waiting for the next tick's full alerts array.
  applyAlertUpdate: (hazard, alert) =>
    set((s) => {
      const prev = s.byHazard[hazard] ?? emptyState();
      const exists = prev.alerts.some((a) => a.id === alert.id);
      const alerts = exists ? prev.alerts.map((a) => (a.id === alert.id ? alert : a)) : [...prev.alerts, alert];
      return { byHazard: { ...s.byHazard, [hazard]: { ...prev, alerts } } };
    }),
  // A discrete 'assistance.updated' message (create/approve/alternative) — applied immediately,
  // same convention as `applyAlertUpdate`.
  applyAssistanceUpdate: (hazard, request) =>
    set((s) => {
      const prev = s.byHazard[hazard] ?? emptyState();
      const exists = prev.assistanceRequests.some((r) => r.id === request.id);
      const assistanceRequests = exists
        ? prev.assistanceRequests.map((r) => (r.id === request.id ? request : r))
        : [...prev.assistanceRequests, request];
      return { byHazard: { ...s.byHazard, [hazard]: { ...prev, assistanceRequests } } };
    }),
  // One-time fill from the REST `/scenarios/:hazard` payload (which now carries the same live
  // incidents/requests/alerts the engine broadcasts), so a page refresh renders these panels from
  // this snapshot immediately instead of sitting empty until the next WS snapshot/tick arrives. Never
  // overwrites a store already fed by the socket — `connected` is the signal the WS has taken over.
  seedFromScenario: (hazard, seed) =>
    set((s) => {
      const prev = s.byHazard[hazard] ?? emptyState();
      if (prev.connected) return s;
      return {
        byHazard: {
          ...s.byHazard,
          [hazard]: {
            ...prev,
            alerts: seed.liveAlerts ?? prev.alerts,
            incidents: seed.liveIncidents ?? prev.incidents,
            assistanceRequests: seed.assistanceRequests ?? prev.assistanceRequests,
          },
        },
      };
    }),
}));

export function useSimState(hazard: HazardMode): HazardSimState {
  return useSimulationStore((s) => s.byHazard[hazard] ?? emptyState());
}
export function useSimTick(hazard: HazardMode): number {
  return useSimulationStore((s) => s.byHazard[hazard]?.tick ?? 0);
}
export function useSimAt(hazard: HazardMode): string {
  return useSimulationStore((s) => s.byHazard[hazard]?.at ?? '');
}
export function useSimKpis(hazard: HazardMode): Record<string, number> {
  return useSimulationStore((s) => s.byHazard[hazard]?.kpis ?? {});
}
const EMPTY_KPI_HISTORY: KpiHistoryEntry[] = [];
export function useSimKpiHistory(hazard: HazardMode): KpiHistoryEntry[] {
  return useSimulationStore((s) => s.byHazard[hazard]?.kpiHistory ?? EMPTY_KPI_HISTORY);
}
export function useSimPositions(hazard: HazardMode): Record<string, LatLng> {
  return useSimulationStore((s) => s.byHazard[hazard]?.positions ?? {});
}
const EMPTY_FEED: SimEvent[] = [];
export function useSimFeed(hazard: HazardMode): SimEvent[] {
  return useSimulationStore((s) => s.byHazard[hazard]?.feed ?? EMPTY_FEED);
}
const EMPTY_MOVERS: MovingAsset[] = [];
export function useSimMovers(hazard: HazardMode): MovingAsset[] {
  return useSimulationStore((s) => s.byHazard[hazard]?.movers ?? EMPTY_MOVERS);
}
export function useSimNdrfPositions(hazard: HazardMode): Record<string, LatLng> {
  return useSimulationStore((s) => s.byHazard[hazard]?.ndrfPositions ?? {});
}
export function useSimAlerts(hazard: HazardMode): AlertRecord[] {
  return useSimulationStore((s) => s.byHazard[hazard]?.alerts ?? []);
}
export function useSimIncidents(hazard: HazardMode): IncidentRecord[] {
  return useSimulationStore((s) => s.byHazard[hazard]?.incidents ?? []);
}
export function useSimAssistanceRequests(hazard: HazardMode): AssistanceRequest[] {
  return useSimulationStore((s) => s.byHazard[hazard]?.assistanceRequests ?? []);
}
export function useSimControls(hazard: HazardMode): { paused: boolean; frozen: boolean; speed: 0.1 | 0.25 | 1 | 4; connected: boolean; demoMode: boolean } {
  return useSimulationStore((s) => {
    const h = s.byHazard[hazard];
    return { paused: h?.paused ?? false, frozen: h?.frozen ?? false, speed: h?.speed ?? 1, connected: h?.connected ?? false, demoMode: h?.demoMode ?? false };
  });
}
