import { useMemo } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import {
  queryOperationalInsights, deriveCoreTiles, deriveHazardHeaderTile, deriveHazardTiles, deriveDrillDown,
  buildAreaBrief, responseCycleCounts, type CoreTile, type HazardHeaderTile, type DrillDownContent,
  type AreaBrief, type AreaBriefEntityType, type ResponseCycleCounts,
} from '@simulation';
import { apiJson, apiFetch } from './client';
import { useStore } from '../store/uiStore';
import { useSimulationStore } from '../store/simulationStore';
import type {
  ScenarioData, HazardMode, KpiInsight, KpiTileDef, Horizon, AdvisorySummary, AdvisoryDetail, DocSpec, ExportFormat,
  KpiModule, OperationalInsightTable, SourceEntry, AlertRecord, AssistanceRequest, AlertSeverityValue,
} from '@shared';

export interface ReplayEvent {
  tick: number;
  at: string;
  kind: string;
  entityType: string;
  entityId?: string;
  data: Record<string, unknown>;
}
export interface AfterActionReplay {
  onsetTick: number;
  onsetAt: string | null;
  lastTick: number;
  firstRescueMinutes: number | null;
  totalRescueEvents: number;
  totalEvacuationEvents: number;
  events: ReplayEvent[];
}

/** Real replay history from the simulation's own event log — response times and dispatch records, not static content. */
export function useAfterActionReplay(hazard: HazardMode) {
  return useQuery({
    queryKey: ['afterAction', 'replay', hazard],
    queryFn: () => apiJson<AfterActionReplay>(`/after-action/replay?scenarioHazard=${hazard}`),
  });
}

export function useScenario(): ScenarioData {
  const hazardMode = useStore((s) => s.hazardMode);
  const { data } = useSuspenseQuery({
    queryKey: ['scenario', hazardMode],
    queryFn: () => apiJson<ScenarioData>(`/scenarios/${hazardMode}`),
    staleTime: 10_000,
  });
  return data;
}

/** The simulation tick drives these views' refresh (useTickSync in hooks/useLiveUpdates.ts); this slow poll is
 * only a backstop for changes that don't advance the tick (e.g. while paused). */
const SYNC_BACKSTOP_MS = 15_000;

const ALL_HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];

/**
 * The India national overview's summary cards need a figure for every hazard at once, not just the
 * currently-selected one — this app otherwise only ever loads one hazard's scenario at a time. Shares
 * the same `['scenario', hazard]` cache `useScenario()` already populates for the active hazard (so
 * switching to the national view never double-fetches it), and never suspends — the other three
 * hazards' cards simply show a loading state until their own REST calls land. Only the currently
 * selected hazard's figures tick live over WebSocket; the rest reflect that hazard's own last REST
 * sync, which the UI must label honestly rather than imply all four are live simultaneously.
 */
export function useAllHazardsSummary(): { hazard: HazardMode; data?: ScenarioData; isLoading: boolean }[] {
  const results = useQueries({
    queries: ALL_HAZARDS.map((hazard) => ({
      queryKey: ['scenario', hazard],
      queryFn: () => apiJson<ScenarioData>(`/scenarios/${hazard}`),
      staleTime: 10_000,
    })),
  });
  return ALL_HAZARDS.map((hazard, i) => ({ hazard, data: results[i].data, isLoading: results[i].isLoading }));
}

export function useKpiInsight(
  hazard: HazardMode,
  kpiId: string,
  horizon: Horizon,
  district: string | undefined,
  forecast: boolean,
  compare: boolean,
  enabled: boolean,
) {
  const params = new URLSearchParams({ scenarioHazard: hazard, horizon, forecast: String(forecast), compare: String(compare) });
  if (district) params.set('district', district);
  return useQuery({
    queryKey: ['kpi', hazard, kpiId, horizon, district, forecast, compare],
    queryFn: () => apiJson<KpiInsight>(`/kpis/${kpiId}?${params.toString()}`),
    enabled,
  });
}

export function useAdvisories(hazard: HazardMode) {
  return useQuery({
    queryKey: ['advisories', hazard],
    queryFn: () => apiJson<AdvisorySummary>(`/advisories?scenarioHazard=${hazard}`),
    staleTime: 15_000,
  });
}

/** Top-3 priority actions for a module's page-level advisory strip (brief §6). */
export function useModuleAdvisories(hazard: HazardMode, module: KpiModule) {
  return useQuery({
    queryKey: ['advisories', 'module', hazard, module],
    queryFn: () => apiJson<AdvisoryDetail[]>(`/advisories/module/${module}?scenarioHazard=${hazard}`),
    staleTime: 15_000,
  });
}

/** Every structured, KPI-driven advisory for the scenario, ranked by severity — used by the full
 * Situational Awareness > Advisories list (brief Phase 8a: top 3 live in the page-level strip, "the
 * rest" live here), not just one module's top 3. */
export function useAllAdvisories(hazard: HazardMode) {
  return useQuery({
    queryKey: ['advisories', 'detailed', hazard],
    queryFn: () => apiJson<AdvisoryDetail[]>(`/advisories/detailed?scenarioHazard=${hazard}`),
    staleTime: 15_000,
  });
}

/** The structured advisory shown in a KPI's detail drawer. */
export function useKpiAdvisory(hazard: HazardMode, kpiId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['advisories', 'kpi', hazard, kpiId],
    queryFn: () => apiJson<AdvisoryDetail>(`/advisories/kpi/${kpiId}?scenarioHazard=${hazard}`),
    enabled,
  });
}

export function useApplyAdvisory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { scenarioHazard: HazardMode; advisoryId: string; module?: KpiModule; kpiId?: string }) =>
      apiJson<{ id: string; applied: boolean; appliedResultType: string | null; appliedResultId: string | null }>('/advisories/apply', {
        method: 'POST', body: JSON.stringify({ scenarioHazard: vars.scenarioHazard, advisoryId: vars.advisoryId }),
      }),
    onSuccess: (_data, vars) => {
      if (vars.kpiId) {
        qc.invalidateQueries({ queryKey: ['kpi', vars.scenarioHazard, vars.kpiId] });
        qc.invalidateQueries({ queryKey: ['advisories', 'kpi', vars.scenarioHazard, vars.kpiId] });
      }
      if (vars.module) qc.invalidateQueries({ queryKey: ['advisories', 'module', vars.scenarioHazard, vars.module] });
      qc.invalidateQueries({ queryKey: ['advisories', vars.scenarioHazard] });
      qc.invalidateQueries({ queryKey: ['scenario', vars.scenarioHazard] });
    },
  });
}

/** Pause/resume/speed/reset/freeze — the simulation's own state change is pushed back over the WS `tick` message, not the mutation response. */
export function useSimulationControl() {
  return useMutation({
    mutationFn: (vars: {
      scenarioHazard: HazardMode;
      action: 'pause' | 'resume' | 'freeze' | 'unfreeze' | 'speed' | 'reset' | 'jumpToPhase' | 'demoMode';
      speed?: 0.1 | 0.25 | 1 | 4;
      phase?: 'warning' | 'impact' | 'peak_response' | 'recovery';
      on?: boolean;
    }) => apiJson('/simulation/control', { method: 'POST', body: JSON.stringify(vars) }),
  });
}

/** KPI card row for one module (brief §1/§4) — real-time status/provenance/trend computed server-side. */
export function useModuleKpis(hazard: HazardMode, module: KpiModule) {
  return useQuery({
    queryKey: ['moduleKpis', hazard, module],
    queryFn: () => apiJson<KpiTileDef[]>(`/kpis?scenarioHazard=${hazard}&module=${module}`),
  });
}

/** The 5 Core tiles (KPI rebuild Stage 1) — identical across every hazard. Same static-mode fallback
 * convention as `useOperationalInsights`: computed locally off the static engine's own state via the
 * exact same `deriveCoreTiles` the server route uses, whenever there's no live backend connection. */
export function useCoreTiles(hazard: HazardMode) {
  const staticState = useSimulationStore((s) => s.staticState[hazard]);
  const query = useQuery({
    queryKey: ['coreTiles', hazard],
    queryFn: () => apiJson<CoreTile[]>(`/kpis/core-tiles?scenarioHazard=${hazard}`),
    enabled: !staticState,
    refetchInterval: staticState ? false : SYNC_BACKSTOP_MS,
  });
  const localResult = useMemo(() => (staticState ? deriveCoreTiles(staticState) : null), [staticState]);
  if (staticState) return { ...query, data: localResult ?? undefined, isLoading: false };
  return query;
}

/** The hazard header tile + 3-6 hazard-specific tiles (KPI rebuild Stage 2) — same static-mode
 * fallback convention as `useCoreTiles`. */
export function useHazardTiles(hazard: HazardMode) {
  const staticState = useSimulationStore((s) => s.staticState[hazard]);
  const query = useQuery({
    queryKey: ['hazardTiles', hazard],
    queryFn: () => apiJson<{ header: HazardHeaderTile; tiles: CoreTile[] }>(`/kpis/hazard-tiles?scenarioHazard=${hazard}`),
    enabled: !staticState,
    refetchInterval: staticState ? false : SYNC_BACKSTOP_MS,
  });
  const localResult = useMemo(
    () => (staticState ? { header: deriveHazardHeaderTile(staticState), tiles: deriveHazardTiles(staticState) } : null),
    [staticState],
  );
  if (staticState) return { ...query, data: localResult ?? undefined, isLoading: false };
  return query;
}

/** A Core/hazard tile's own drill-down (KPI rebuild Stage 3) — same static-mode fallback convention
 * as `useCoreTiles`/`useHazardTiles`. `enabled` lets the caller only fetch once a drawer is actually
 * open, instead of pre-fetching every tile's drill-down up front. */
export function useTileDrillDown(hazard: HazardMode, kind: string | undefined) {
  const staticState = useSimulationStore((s) => s.staticState[hazard]);
  const query = useQuery({
    queryKey: ['tileDrillDown', hazard, kind],
    queryFn: () => apiJson<DrillDownContent>(`/kpis/tile-drilldown/${kind}?scenarioHazard=${hazard}`),
    enabled: !!kind && !staticState,
    refetchInterval: staticState ? false : SYNC_BACKSTOP_MS,
  });
  const localResult = useMemo(() => (staticState && kind ? deriveDrillDown(staticState, kind) : null), [staticState, kind]);
  if (staticState) return { ...query, data: localResult ?? undefined, isLoading: false };
  return query;
}

/** Phase 3 sub-item 1 — the generic Area Brief drawer for any clicked map entity that isn't an
 * incident (incidents already have their own richer drawer). Same static-mode fallback convention as
 * `useTileDrillDown` above. */
export function useAreaBrief(hazard: HazardMode, entityType: AreaBriefEntityType | undefined, entityId: string | undefined) {
  const staticState = useSimulationStore((s) => s.staticState[hazard]);
  const query = useQuery({
    queryKey: ['areaBrief', hazard, entityType, entityId],
    queryFn: () => apiJson<AreaBrief>(`/area-brief/${entityType}/${entityId}?scenarioHazard=${hazard}`),
    enabled: !!entityType && !!entityId && !staticState,
    refetchInterval: staticState ? false : SYNC_BACKSTOP_MS,
  });
  const localResult = useMemo(
    () => (staticState && entityType && entityId ? buildAreaBrief(staticState, entityType, entityId) : null),
    [staticState, entityType, entityId],
  );
  if (staticState) return { ...query, data: localResult ?? undefined, isLoading: false };
  return query;
}

/** Phase 3 sub-item 2 — the Response Cycle bar's 7 stage counts. */
export function useResponseCycleCounts(hazard: HazardMode) {
  const staticState = useSimulationStore((s) => s.staticState[hazard]);
  const query = useQuery({
    queryKey: ['responseCycle', hazard],
    queryFn: () => apiJson<ResponseCycleCounts>(`/area-brief/response-cycle?scenarioHazard=${hazard}`),
    enabled: !staticState,
    refetchInterval: staticState ? false : SYNC_BACKSTOP_MS,
  });
  const localResult = useMemo(() => (staticState ? responseCycleCounts(staticState) : null), [staticState]);
  if (staticState) return { ...query, data: localResult ?? undefined, isLoading: false };
  return query;
}

/** Sortable/searchable/filterable rows for a table KPI (brief §3/§7). */
/**
 * In static mode (no backend — see `src/simulation/staticRunner.ts`) there's no REST endpoint to call,
 * so this computes the identical `{ kind, columns, rows }` shape locally, off the static engine's own
 * live state, via the exact same `queryOperationalInsights` the server route uses — never a second,
 * drifting implementation of the filter/search/sort logic. Falls back to the normal REST query
 * whenever a live backend connection exists.
 */
export function useOperationalInsights(hazard: HazardMode, kind: string, opts?: { search?: string; district?: string; status?: string; sortBy?: string; sortDir?: 'asc' | 'desc' }) {
  const staticState = useSimulationStore((s) => s.staticState[hazard]);
  const params = new URLSearchParams({ scenarioHazard: hazard, kind });
  if (opts?.search) params.set('search', opts.search);
  if (opts?.district) params.set('district', opts.district);
  if (opts?.status) params.set('status', opts.status);
  if (opts?.sortBy) params.set('sortBy', opts.sortBy);
  if (opts?.sortDir) params.set('sortDir', opts.sortDir);

  const query = useQuery({
    queryKey: ['operationalInsights', hazard, kind, opts],
    queryFn: () => apiJson<OperationalInsightTable>(`/operational-insights?${params.toString()}`),
    enabled: !staticState,
  });
  const localResult = useMemo(
    () => (staticState ? queryOperationalInsights(staticState, kind, opts ?? {}) : null),
    [staticState, kind, opts],
  );

  if (staticState) return { ...query, data: localResult ?? undefined, isLoading: false };
  return query;
}

export function useSources(hazard: HazardMode) {
  return useQuery({
    queryKey: ['sources', hazard],
    queryFn: () => apiJson<SourceEntry[]>(`/sources?scenarioHazard=${hazard}`),
    staleTime: 60_000,
  });
}

const EXT: Record<ExportFormat, string> = { PDF: 'pdf', EXCEL: 'xlsx', CSV: 'csv', PNG: 'png' };

export async function downloadExport(spec: DocSpec, format: ExportFormat, hazard?: HazardMode) {
  const res = await apiFetch('/exports', {
    method: 'POST',
    body: JSON.stringify({ scenarioHazard: hazard, format, title: spec.title, subtitle: spec.subtitle, sections: spec.sections }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: 'Export failed.' }));
    throw new Error(body.message ?? 'Export failed.');
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const fileName = match?.[1] ?? `export.${EXT[format]}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---- Alert engine (banner / bell / drill-down) — the live records themselves are read from
// `useSimAlerts` (fed by the WS tick + 'alert.updated' broadcasts), not refetched here; these
// mutations just POST the action and apply the result to that same store immediately. ----

function useAlertMutation<TVars extends { scenarioHazard: HazardMode; alertId: string }>(
  path: (v: TVars) => string, body: (v: TVars) => Record<string, unknown>,
) {
  return useMutation({
    mutationFn: (vars: TVars) =>
      apiJson<AlertRecord>(path(vars), { method: 'POST', body: JSON.stringify({ scenarioHazard: vars.scenarioHazard, ...body(vars) }) }),
    onSuccess: (alert, vars) => useSimulationStore.getState().applyAlertUpdate(vars.scenarioHazard, alert),
  });
}

export function useAcknowledgeAlert() {
  return useAlertMutation<{ scenarioHazard: HazardMode; alertId: string }>(
    (v) => `/alerts/${v.alertId}/acknowledge`, () => ({}),
  );
}
export function useAssignAlert() {
  return useAlertMutation<{ scenarioHazard: HazardMode; alertId: string; agency: string }>(
    (v) => `/alerts/${v.alertId}/assign`, (v) => ({ agency: v.agency }),
  );
}
export function useEscalateAlert() {
  return useAlertMutation<{ scenarioHazard: HazardMode; alertId: string }>(
    (v) => `/alerts/${v.alertId}/escalate`, () => ({}),
  );
}
export function useResolveAlert() {
  return useAlertMutation<{ scenarioHazard: HazardMode; alertId: string; note: string }>(
    (v) => `/alerts/${v.alertId}/resolve`, (v) => ({ note: v.note }),
  );
}
export function useSnoozeAlert() {
  return useAlertMutation<{ scenarioHazard: HazardMode; alertId: string; minutes?: number }>(
    (v) => `/alerts/${v.alertId}/snooze`, (v) => ({ minutes: v.minutes ?? 15 }),
  );
}

export function useApplyAlertAction() {
  return useMutation({
    mutationFn: (vars: { scenarioHazard: HazardMode; alertId: string; actionText: string; ownerAgency: string }) =>
      apiJson<{ task: { id: string }; alert: AlertRecord | null }>(`/alerts/${vars.alertId}/apply`, {
        method: 'POST', body: JSON.stringify({ scenarioHazard: vars.scenarioHazard, actionText: vars.actionText, ownerAgency: vars.ownerAgency }),
      }),
    onSuccess: (data, vars) => { if (data.alert) useSimulationStore.getState().applyAlertUpdate(vars.scenarioHazard, data.alert); },
  });
}

// ---- Assistance requests — fed by `useSimAssistanceRequests` (WS tick + 'assistance.updated'
// broadcasts), same convention as alerts; these mutations just POST the action and apply the result to
// that same store immediately so the tracker/map/board update without waiting for the next tick. ----

export function useCreateAssistanceRequest() {
  return useMutation({
    mutationFn: (vars: {
      scenarioHazard: HazardMode; incidentId: string; assistanceType: string; reason: string;
      priority: AlertSeverityValue; requestingAgency: string;
    }) =>
      apiJson<AssistanceRequest>('/assistance', {
        method: 'POST',
        body: JSON.stringify({
          scenarioHazard: vars.scenarioHazard, incidentId: vars.incidentId, assistanceType: vars.assistanceType,
          reason: vars.reason, priority: vars.priority, requestingAgency: vars.requestingAgency,
        }),
      }),
    onSuccess: (request, vars) => useSimulationStore.getState().applyAssistanceUpdate(vars.scenarioHazard, request),
  });
}

export function useApproveAssistanceRequest() {
  return useMutation({
    mutationFn: (vars: { scenarioHazard: HazardMode; requestId: string }) =>
      apiJson<AssistanceRequest>(`/assistance/${vars.requestId}/approve`, {
        method: 'POST', body: JSON.stringify({ scenarioHazard: vars.scenarioHazard }),
      }),
    onSuccess: (request, vars) => useSimulationStore.getState().applyAssistanceUpdate(vars.scenarioHazard, request),
  });
}

export function useRequestAlternative() {
  return useMutation({
    mutationFn: (vars: { scenarioHazard: HazardMode; requestId: string }) =>
      apiJson<AssistanceRequest>(`/assistance/${vars.requestId}/alternative`, {
        method: 'POST', body: JSON.stringify({ scenarioHazard: vars.scenarioHazard }),
      }),
    onSuccess: (request, vars) => useSimulationStore.getState().applyAssistanceUpdate(vars.scenarioHazard, request),
  });
}

/** Demo Mode's "Show rejected-request path" button — one call stages a scripted Rejected request plus
 * its alternative on the given incident, repeatable on demand. */
export function useDemoShowRejectedPath() {
  return useMutation({
    mutationFn: (vars: { scenarioHazard: HazardMode; incidentId: string }) =>
      apiJson<{ rejected: AssistanceRequest; alternative?: AssistanceRequest }>('/assistance/demo/rejected-path', {
        method: 'POST', body: JSON.stringify(vars),
      }),
    onSuccess: (result, vars) => {
      const store = useSimulationStore.getState();
      store.applyAssistanceUpdate(vars.scenarioHazard, result.rejected);
      if (result.alternative) store.applyAssistanceUpdate(vars.scenarioHazard, result.alternative);
    },
  });
}
