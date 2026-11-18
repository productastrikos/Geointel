import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiJson, wsUrl, loadSession } from '../api/client';
import type { HazardMode, LatLng, ScenarioData } from '@shared';
import { useAuthStore } from '../auth/authStore';
import { useSimulationStore, type SimTickPayload } from '../store/simulationStore';
import type { AlertRecord, AssistanceRequest, ResponsePlanApproval } from '@shared';
import { usePlanStore } from '../store/planStore';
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
  const applyAssistanceUpdate = useSimulationStore((s) => s.applyAssistanceUpdate);
  const seedFromScenario = useSimulationStore((s) => s.seedFromScenario);
  const resetHazardState = useSimulationStore((s) => s.resetHazardState);
  const [connected, setLocalConnected] = useState(false);
  const retryRef = useRef(0);

  // Reads the same `['scenario', hazard]` cache entry `useScenario()` populates (no extra fetch while
  // that query is already cached/fresh) so a page refresh can fill incidents/requests/alerts from the
  // REST snapshot before the socket's own 'snapshot' message arrives — see `seedFromScenario`.
  const { data: scenarioSeed } = useQuery({
    queryKey: ['scenario', hazard],
    queryFn: () => apiJson<ScenarioData>(`/scenarios/${hazard}`),
    staleTime: 10_000,
  });
  useEffect(() => {
    if (!scenarioSeed) return;
    seedFromScenario(hazard, {
      liveAlerts: scenarioSeed.liveAlerts, liveIncidents: scenarioSeed.liveIncidents, assistanceRequests: scenarioSeed.assistanceRequests,
    });
  }, [hazard, scenarioSeed, seedFromScenario]);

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
        // Auth travels as this socket's first frame, never in the URL (brief §10) — the server
        // waits for exactly this before subscribing or sending anything back.
        socket?.send(JSON.stringify({ type: 'auth', token: loadSession()?.accessToken ?? '' }));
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
          handleEvent(qc, hazard, msg, applyPayload, applyAlertUpdate, applyAssistanceUpdate, resetHazardState);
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
  }, [hazard, user, qc, applyPayload, setConnected, applyAlertUpdate, applyAssistanceUpdate, resetHazardState]);

  return connected;
}

function handleEvent(
  qc: QueryClient,
  hazard: HazardMode,
  msg: WsEvent,
  applyPayload: (hazard: HazardMode, payload: SimTickPayload) => void,
  applyAlertUpdate: (hazard: HazardMode, alert: AlertRecord) => void,
  applyAssistanceUpdate: (hazard: HazardMode, request: AssistanceRequest) => void,
  resetHazardState: (hazard: HazardMode) => void,
) {
  switch (msg.type) {
    case 'snapshot':
    case 'tick':
      applyPayload(hazard, msg.payload as SimTickPayload);
      break;
    case 'scenario.reset':
      // Restart at Peak response / Jump to phase (brief follow-up §2) — the engine just rebuilt at a
      // lower tick than this client last saw. Wipe the client-held tick history (so the next 'tick'
      // message starts clean, not appended after a higher stale tick) and every REST-fetched view of
      // this hazard (incident timeline, alerts overview, advisories, KPI drawers, tile drill-downs),
      // so nothing on screen keeps showing the previous run's data at the previous run's tick.
      resetHazardState(hazard);
      qc.invalidateQueries({ predicate: (q) => Array.isArray(q.queryKey) && q.queryKey.includes(hazard) });
      break;
    case 'alert.updated':
      applyAlertUpdate(hazard, msg.payload as AlertRecord);
      break;
    case 'assistance.updated':
      applyAssistanceUpdate(hazard, msg.payload as AssistanceRequest);
      // A new/changed request can move an asset or NDRF team, or add a mission marker — refetch the
      // REST scenario so modules reading it directly (Resources, NDRF, Operations) pick it up too.
      qc.invalidateQueries({ queryKey: ['scenario', hazard] });
      break;
    case 'plan.updated':
      // A response plan was submitted/decided — updates the requester's plan card and the Commander's prompt.
      usePlanStore.getState().applyApproval(msg.payload as ResponsePlanApproval);
      qc.invalidateQueries({ queryKey: ['plan-approvals'] });
      break;
    case 'task.updated':
    case 'message.new':
      qc.invalidateQueries({ queryKey: ['scenario', hazard] });
      break;
    default:
      break;
  }
}
