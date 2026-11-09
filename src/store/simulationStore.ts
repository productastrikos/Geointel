import { create } from 'zustand';
import type { HazardMode, LatLng, AlertRecord, IncidentRecord, AssistanceRequest } from '@shared';
import type { SimulationState } from '@simulation';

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
  positions: Record<string, LatLng>;
  ndrfPositions: Record<string, LatLng>;
  paused: boolean;
  frozen: boolean;
  speed: 1 | 10 | 60;
  connected: boolean;
  events: SimEvent[];
  alerts: AlertRecord[];
  incidents: IncidentRecord[];
  assistanceRequests: AssistanceRequest[];
  demoMode: boolean;
}

export type SimTickPayload = Omit<HazardSimState, 'connected' | 'events' | 'alerts' | 'incidents' | 'assistanceRequests'> & {
  events?: SimEvent[]; alerts?: AlertRecord[]; incidents?: IncidentRecord[]; assistanceRequests?: AssistanceRequest[];
};

function emptyState(): HazardSimState {
  return {
    tick: 0, at: '', kpis: {}, positions: {}, ndrfPositions: {}, paused: false, frozen: false, speed: 1,
    connected: false, events: [], alerts: [], incidents: [], assistanceRequests: [], demoMode: false,
  };
}

interface SimulationStoreShape {
  byHazard: Partial<Record<HazardMode, HazardSimState>>;
  applyPayload: (hazard: HazardMode, payload: SimTickPayload) => void;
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
      return {
        byHazard: {
          ...s.byHazard,
          [hazard]: {
            ...prev, ...payload, events: payload.events ?? [], alerts: payload.alerts ?? prev.alerts,
            incidents: payload.incidents ?? prev.incidents, assistanceRequests: payload.assistanceRequests ?? prev.assistanceRequests,
            connected: true,
          },
        },
      };
    }),
  setConnected: (hazard, connected) =>
    set((s) => ({ byHazard: { ...s.byHazard, [hazard]: { ...(s.byHazard[hazard] ?? emptyState()), connected } } })),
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
export function useSimPositions(hazard: HazardMode): Record<string, LatLng> {
  return useSimulationStore((s) => s.byHazard[hazard]?.positions ?? {});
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
export function useSimControls(hazard: HazardMode): { paused: boolean; frozen: boolean; speed: 1 | 10 | 60; connected: boolean; demoMode: boolean } {
  return useSimulationStore((s) => {
    const h = s.byHazard[hazard];
    return { paused: h?.paused ?? false, frozen: h?.frozen ?? false, speed: h?.speed ?? 1, connected: h?.connected ?? false, demoMode: h?.demoMode ?? false };
  });
}
