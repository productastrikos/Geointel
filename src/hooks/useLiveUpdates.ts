import { useEffect, useRef, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { wsUrl } from '../api/client';
import type { HazardMode, LatLng, ScenarioData } from '@shared';
import { useAuthStore } from '../auth/authStore';
import { useSimulationStore, type SimTickPayload } from '../store/simulationStore';
import type { AlertRecord } from '@shared';
import { startStaticEngine } from '../simulation/staticRunner';

type WsEvent = { type: string; hazard: HazardMode; payload: unknown; at: string };

/** Give up on the live socket and fall back to the local (browser-side) simulation after this many failed reconnects. */
const STATIC_FALLBACK_AFTER_RETRIES = 3;

/** Latest server-pushed position per moving-asset id for this hazard — now backed by the one simulation store. */
export function useLivePositions(hazard: HazardMode): Record<string, LatLng> {
  return useSimulationStore((s) => s.byHazard[hazard]?.positions ?? {});
}

/**
 * Subscribes to the hazard-scoped WebSocket channel — one socket per hazard, mounted once at the Shell
 * level. The engine's `snapshot` (on connect) and `tick` (every second) messages both apply to the one
 * client-wide simulation store (`src/store/simulationStore.ts`), which every page reads via selectors.
 * `task.updated` / `message.new` are discrete user-triggered mutations, not part of the continuous
 * simulation, so they still just invalidate the scenario query for a plain refetch.
 */
export function useLiveUpdates(hazard: HazardMode) {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const applyPayload = useSimulationStore((s) => s.applyPayload);
  const setConnected = useSimulationStore((s) => s.setConnected);
  const applyAlertUpdate = useSimulationStore((s) => s.applyAlertUpdate);
  const [connected, setLocalConnected] = useState(false);
  const retryRef = useRef(0);

  useEffect(() => {
    if (!user) return;
    let socket: WebSocket | null = null;
    let closedByEffect = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let stopStaticEngine: (() => void) | null = null;

    function fallBackToStaticEngine() {
      if (stopStaticEngine) return;
      const baseline = qc.getQueryData<ScenarioData>(['scenario', hazard]);
      if (!baseline) return; // nothing cached yet to seed from — keep retrying the socket instead
      stopStaticEngine = startStaticEngine(hazard, baseline, `${hazard}-static-v1`);
    }

    function connect() {
      socket = new WebSocket(wsUrl(hazard));
      socket.onopen = () => {
        setLocalConnected(true); setConnected(hazard, true); retryRef.current = 0;
        if (stopStaticEngine) { stopStaticEngine(); stopStaticEngine = null; }
      };
      socket.onclose = () => {
        setLocalConnected(false);
        if (closedByEffect) return;
        if (retryRef.current >= STATIC_FALLBACK_AFTER_RETRIES) fallBackToStaticEngine();
        else setConnected(hazard, false);
        const delay = Math.min(15000, 1000 * 2 ** retryRef.current);
        retryRef.current += 1;
        retryTimer = setTimeout(connect, delay);
      };
      socket.onerror = () => socket?.close();
      socket.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as WsEvent;
          handleEvent(qc, hazard, msg, applyPayload, applyAlertUpdate);
        } catch {
          /* ignore malformed frame */
        }
      };
    }
    connect();

    return () => {
      closedByEffect = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (stopStaticEngine) stopStaticEngine();
      socket?.close();
    };
  }, [hazard, user, qc, applyPayload, setConnected, applyAlertUpdate]);

  return connected;
}

function handleEvent(
  qc: QueryClient,
  hazard: HazardMode,
  msg: WsEvent,
  applyPayload: (hazard: HazardMode, payload: SimTickPayload) => void,
  applyAlertUpdate: (hazard: HazardMode, alert: AlertRecord) => void,
) {
  switch (msg.type) {
    case 'snapshot':
    case 'tick':
      applyPayload(hazard, msg.payload as SimTickPayload);
      break;
    case 'alert.updated':
      applyAlertUpdate(hazard, msg.payload as AlertRecord);
      break;
    case 'task.updated':
    case 'message.new':
      qc.invalidateQueries({ queryKey: ['scenario', hazard] });
      break;
    default:
      break;
  }
}
