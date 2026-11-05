import { create } from 'zustand';
import type { HazardMode, LatLng, AlertRecord } from '@shared';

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
}

export type SimTickPayload = Omit<HazardSimState, 'connected' | 'events' | 'alerts'> & { events?: SimEvent[]; alerts?: AlertRecord[] };

function emptyState(): HazardSimState {
  return { tick: 0, at: '', kpis: {}, positions: {}, ndrfPositions: {}, paused: false, frozen: false, speed: 1, connected: false, events: [], alerts: [] };
}

interface SimulationStoreShape {
  byHazard: Partial<Record<HazardMode, HazardSimState>>;
  applyPayload: (hazard: HazardMode, payload: SimTickPayload) => void;
  setConnected: (hazard: HazardMode, connected: boolean) => void;
  applyAlertUpdate: (hazard: HazardMode, alert: AlertRecord) => void;
}

/**
 * The one client store every page reads live simulation data from (via the selectors below), fed by
 * `useLiveUpdates`'s single WebSocket connection per hazard. Both the connect-time `snapshot` message
 * and every ongoing per-second `tick` message share the same payload shape, so both apply identically.
 */
export const useSimulationStore = create<SimulationStoreShape>((set) => ({
  byHazard: {},
  applyPayload: (hazard, payload) =>
    set((s) => {
      const prev = s.byHazard[hazard] ?? emptyState();
      return { byHazard: { ...s.byHazard, [hazard]: { ...prev, ...payload, events: payload.events ?? [], alerts: payload.alerts ?? prev.alerts, connected: true } } };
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
export function useSimControls(hazard: HazardMode): { paused: boolean; frozen: boolean; speed: 1 | 10 | 60; connected: boolean } {
  return useSimulationStore((s) => {
    const h = s.byHazard[hazard];
    return { paused: h?.paused ?? false, frozen: h?.frozen ?? false, speed: h?.speed ?? 1, connected: h?.connected ?? false };
  });
}
