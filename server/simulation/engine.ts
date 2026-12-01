import type { HazardMode, NdrfTeam, AlertSeverityValue } from '@shared';
import {
  createInitialState, advanceTick, applyAdvisory as rulesApplyAdvisory, completeTask as rulesCompleteTask,
  deriveKpis, acknowledgeAlert, assignAlert, escalateAlert, resolveAlert, snoozeAlert, createFollowUpTask,
  createAssistanceRequest, approveAssistanceRequest, requestNextAlternative, forceAssistanceOutcome,
  suggestedAssistanceType,
  PHASE_TICKS, DEFAULT_BOOT_PHASE, ambientPeriodForSpeed,
  type SimulationState, type ScenarioBaseline, type SimulationEventRecord, type ScenarioPhase,
} from '@simulation';
import { env } from '../config.js';
import { broadcast } from '../plugins/websocket.js';
import { loadBaselineFromDb } from '../lib/scenarioRepo.js';
import { persistKpiSnapshots, persistStateSnapshot, persistEvents, clearSimulationHistory } from './persistence.js';
import { moversToWire } from './mappers.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];

/** The fixed, verified-good demo seed per hazard — used ONLY by `jumpToPhase`/`resetEngine` (the
 * presenter-only "Restart at Peak response" and "Jump to phase" controls), never by `ensureEngine`'s
 * own first boot (which already used a fixed `${hazard}-v1` seed) and never by the test suite (which
 * seeds its own engines directly via `createInitialState`, untouched by this constant). Each of these
 * 4 values was swept across seeds 1-200 at every phase tick for its hazard (see A1's seed-sweep script)
 * with zero zero/NaN/contradictory headline KPIs — but `jumpToPhase` previously appended `Date.now()`
 * to its seed, so every "Restart at Peak response" click booted a genuinely new, never-swept random
 * seed. To change a hazard's demo seed later: edit the matching string below, then re-run the sweep
 * script to confirm the new seed is clean before using it.
 */
const DEMO_SEED: Record<HazardMode, string> = {
  cyclone: 'cyclone-demo-v1',
  flood: 'flood-demo-v1',
  landslide: 'landslide-demo-v1',
  seismic: 'seismic-demo-v1',
};

const KPI_PERSIST_EVERY_TICKS = 10;
const SNAPSHOT_PERSIST_EVERY_TICKS = 30;
/** Presenter playback-rate multiplier — how many sim ticks advance per real second. This is purely a
 * PLAYBACK RATE: it changes how often `advanceTick` is called in real time, never what a tick means
 * (`TICKS_PER_SIMULATED_HOUR`, `PHASE_TICKS`, KPI horizon windows in `kpiInsight.ts` are untouched).
 *
 * At `TICKS_PER_SIMULATED_HOUR = 400/72` (simulation/realism.ts), real seconds per simulated hour at
 * each option — i.e. real time compressed by that many times:
 *   0.1x  -> 55.6 real s / sim hour  (~64.8x real time)  <- new default on first boot
 *   0.25x -> 22.2 real s / sim hour  (~162x real time)
 *   1x    ->  5.6 real s / sim hour  (~648x real time)   <- old sole/default speed
 *   4x    ->  1.4 real s / sim hour  (~2,592x real time)
 * A 30-minute sortie (0.5 sim hour) takes ~27.8s at 0.1x, ~2.8s at 1x, ~0.7s at 4x. */
export type EngineSpeed = 0.1 | 0.25 | 1 | 4;
/** Real ms between timer firings. Smaller than 1000ms so sub-1x speeds (which advance less than one
 * tick per second) can still be represented as a fractional accumulator rather than needing a tick to
 * mean "more than one real second," which would be a much larger, riskier change. */
const TICK_BASE_INTERVAL_MS = 250;
export type { ScenarioPhase };

export interface EngineInstance {
  hazard: HazardMode;
  scenarioId: string;
  baseline: ScenarioBaseline;
  state: SimulationState;
  speed: EngineSpeed;
  paused: boolean;
  frozen: boolean;
  /** Fractional tick progress carried between timer firings so sub-1x speeds advance less than one
   * tick per firing without ever running a partial `advanceTick`. */
  tickAccumulator: number;
}

const engines = new Map<HazardMode, EngineInstance>();
let timer: ReturnType<typeof setInterval> | null = null;

/** Nudges one live sensor's reading per tick — ported from the retired simClock.ts, now mutating engine state directly. */
function driftSensors(instance: EngineInstance) {
  const live = instance.state.sensors.filter((s) => s.status === 'live');
  if (live.length === 0 || instance.state.tick % 3 !== 0) return;
  const s = live[instance.state.tick % live.length];
  const base = s.value ?? 1;
  const delta = (Math.sin(instance.state.tick / 2 + s.id.length) * 0.05 + (((instance.state.tick * 7919) % 100) / 100 - 0.5) * 0.03) * base;
  s.value = Math.max(0, Math.round((base + delta) * 100) / 100);
  const unit = (s.reading ?? '').replace(/^[\d.]+/, '').trim();
  s.reading = unit ? `${s.value} ${unit}`.trim() : `${s.value}`;
}

/**
 * Headlessly advances `instance` to `targetTick` — the pure `advanceTick` loop, with no per-tick WS
 * broadcast (there's no one watching yet) and no KPI-snapshot/state-snapshot writes (the seed's own
 * pre-event backfill already covers "history before now" for chart purposes — see docs). Events are
 * still collected and persisted in one batch at the end, so AAR replay still sees the lead-up.
 */
async function fastForwardTo(instance: EngineInstance, targetTick: number): Promise<void> {
  const collected: SimulationEventRecord[] = [];
  while (instance.state.tick < targetTick) {
    const result = advanceTick(instance.state);
    instance.state = result.state;
    collected.push(...result.events);
  }
  if (collected.length > 0) await persistEvents(instance.scenarioId, collected).catch((err) => console.error('[engine] fastForward persistEvents', instance.hazard, err));
}

/** Builds (or returns the existing) engine instance for a hazard, without starting its tick interval — safe to call from tests.
 * A brand-new instance boots already fast-forwarded to `DEFAULT_BOOT_PHASE` (Peak response), not tick 0. */
export async function ensureEngine(hazard: HazardMode): Promise<EngineInstance | null> {
  const existing = engines.get(hazard);
  if (existing) return existing;
  const loaded = await loadBaselineFromDb(hazard);
  if (!loaded) return null;
  const seed = `${hazard}-v1`;
  const state = createInitialState(hazard, loaded.baseline, seed);
  const instance: EngineInstance = {
    hazard, scenarioId: loaded.scenarioId, baseline: loaded.baseline, state, speed: 0.1, paused: false, frozen: false,
    tickAccumulator: 0,
  };
  engines.set(hazard, instance);
  // A fresh in-memory lifetime restarts tick numbering at 0 — any SimulationEvent/SimulationSnapshot
  // rows from a previous server lifetime would otherwise collide with (and duplicate in) this run's.
  await clearSimulationHistory(loaded.scenarioId).catch((err) => console.error('[engine] clearSimulationHistory', hazard, err));
  await fastForwardTo(instance, PHASE_TICKS[hazard][DEFAULT_BOOT_PHASE]);
  return instance;
}

/** "Jump to phase" control — rebuilds the engine from the baseline and fast-forwards to that phase's tick. */
export async function jumpToPhase(hazard: HazardMode, phase: ScenarioPhase): Promise<EngineInstance | null> {
  const loaded = await loadBaselineFromDb(hazard);
  if (!loaded) return null;
  const seed = DEMO_SEED[hazard];
  const state = createInitialState(hazard, loaded.baseline, seed);
  // Jump/Restart keeps whatever speed the presenter already had set, rather than resetting it — a
  // speed change mid-demo shouldn't be silently undone by the next phase jump.
  const previousSpeed = engines.get(hazard)?.speed ?? 0.1;
  const instance: EngineInstance = {
    hazard, scenarioId: loaded.scenarioId, baseline: loaded.baseline, state, speed: previousSpeed, paused: false, frozen: false,
    tickAccumulator: 0,
  };
  engines.set(hazard, instance);
  await clearSimulationHistory(loaded.scenarioId).catch((err) => console.error('[engine] clearSimulationHistory', hazard, err));
  await fastForwardTo(instance, PHASE_TICKS[hazard][phase]);
  // A distinct event, separate from the ordinary per-tick push — tells every connected client that
  // every REST-fetched history (incident timeline, alerts, advisories, KPI drawers) for this hazard
  // is now stale and must be refetched, not just that the live tick/positions moved (brief follow-up
  // §2: a restart/jump left the timeline showing a previous run's higher tick while the header,
  // driven only by the ordinary tick message, had already moved to the new lower one).
  broadcast(hazard, 'scenario.reset', { tick: instance.state.tick });
  broadcastState(instance);
  return instance;
}

/** The payload shape every WS message (connect-snapshot, per-tick, and control-change) shares, so the client applies all three identically. */
export function tickPayload(instance: EngineInstance, events: SimulationEventRecord[] = []) {
  return {
    tick: instance.state.tick,
    at: instance.state.at,
    kpis: deriveKpis(instance.state),
    positions: Object.fromEntries(instance.state.movers.map((m) => [m.id, m.pos])),
    ndrfPositions: Object.fromEntries(instance.state.ndrfTeams.map((t) => [t.id, t.pos])),
    movers: moversToWire(instance.state),
    alerts: instance.state.alerts,
    incidents: instance.state.incidents,
    assistanceRequests: instance.state.assistanceRequests,
    demoMode: instance.state.demoMode,
    paused: instance.paused,
    frozen: instance.frozen,
    speed: instance.speed,
    events,
  };
}

function broadcastState(instance: EngineInstance, events: SimulationEventRecord[] = []) {
  broadcast(instance.hazard, 'tick', tickPayload(instance, events));
}

async function tickInstance(instance: EngineInstance) {
  if (instance.paused || instance.frozen) return;
  instance.tickAccumulator += instance.speed * (TICK_BASE_INTERVAL_MS / 1000);
  let ticksToRun = 0;
  while (instance.tickAccumulator >= 1) {
    instance.tickAccumulator -= 1;
    ticksToRun++;
  }
  if (ticksToRun === 0) return; // sub-1x speed: not yet time for the next tick

  let tickEvents: SimulationEventRecord[] = [];
  for (let i = 0; i < ticksToRun; i++) {
    instance.state.ambientEveryTicks = ambientPeriodForSpeed(instance.speed);
    const result = advanceTick(instance.state);
    instance.state = result.state;
    tickEvents = tickEvents.concat(result.events);
    driftSensors(instance);
  }

  broadcastState(instance, tickEvents);

  if (tickEvents.length > 0) await persistEvents(instance.scenarioId, tickEvents).catch((err) => console.error('[engine] persistEvents', instance.hazard, err));
  if (instance.state.tick % KPI_PERSIST_EVERY_TICKS === 0) {
    await persistKpiSnapshots(instance.scenarioId, instance.state).catch((err) => console.error('[engine] persistKpiSnapshots', instance.hazard, err));
  }
  if (instance.state.tick % SNAPSHOT_PERSIST_EVERY_TICKS === 0) {
    await persistStateSnapshot(instance.scenarioId, instance.state).catch((err) => console.error('[engine] persistStateSnapshot', instance.hazard, err));
  }
}

export async function startAllEngines(): Promise<void> {
  if (!env.simClockEnabled || timer) return;
  for (const hazard of HAZARDS) await ensureEngine(hazard);
  timer = setInterval(() => {
    for (const instance of engines.values()) tickInstance(instance).catch((err) => console.error('[engine] tick', instance.hazard, err));
  }, TICK_BASE_INTERVAL_MS);
}

export function stopAllEngines(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

export function getEngine(hazard: HazardMode): EngineInstance | undefined {
  return engines.get(hazard);
}

export function pauseEngine(hazard: HazardMode): void {
  const i = engines.get(hazard);
  if (!i) return;
  i.paused = true;
  broadcastState(i);
  persistStateSnapshot(i.scenarioId, i.state).catch((err) => console.error('[engine] pause snapshot', hazard, err));
}

export function resumeEngine(hazard: HazardMode): void {
  const i = engines.get(hazard);
  if (!i) return;
  i.paused = false;
  broadcastState(i);
}

export function setSpeed(hazard: HazardMode, speed: EngineSpeed): void {
  const i = engines.get(hazard);
  if (!i) return;
  i.speed = speed;
  broadcastState(i);
}

export function setFrozen(hazard: HazardMode, frozen: boolean): void {
  const i = engines.get(hazard);
  if (!i) return;
  i.frozen = frozen;
  broadcastState(i);
}

/** "Reset scenario" — back to the same demo starting point (Peak response), not tick 0. */
export async function resetEngine(hazard: HazardMode): Promise<EngineInstance | null> {
  return jumpToPhase(hazard, DEFAULT_BOOT_PHASE);
}

// ---- Mutation primitives HTTP routes call so the live state (and anything derived from it) updates within one tick ----

export function applyAdvisoryToEngine(hazard: HazardMode, kpiKey: string): void {
  const i = engines.get(hazard);
  if (i) rulesApplyAdvisory(i.state, kpiKey, i.state.tick);
}

/** A specific asset (matched by its real store id) moves out of Available — mirrors the AssetRequest approval route's DB write. */
export function deployAssetInEngine(hazard: HazardMode, assetId: string): void {
  const i = engines.get(hazard);
  const asset = i?.state.assets.find((a) => a.id === assetId);
  if (asset && asset.status === 'Available') {
    asset.status = 'En-route';
    asset.deployedAtTick = i!.state.tick;
  }
}

export function setTeamStatusInEngine(hazard: HazardMode, teamId: string, status: NdrfTeam['status']): void {
  const i = engines.get(hazard);
  const team = i?.state.ndrfTeams.find((t) => t.id === teamId);
  if (team) {
    team.status = status;
    if (status === 'Completed') rulesCompleteTask(i!.state, teamId, i!.state.tick);
  }
}

// ---- Alert drill-down actions — each one mutates the live engine state, and the route calling it
// broadcasts 'alert.updated' immediately afterward so every open tab reflects it the same tick. ----

export function acknowledgeAlertInEngine(hazard: HazardMode, alertId: string, by: string) {
  const i = engines.get(hazard);
  return i ? acknowledgeAlert(i.state, alertId, by) : undefined;
}

export function assignAlertInEngine(hazard: HazardMode, alertId: string, agency: string) {
  const i = engines.get(hazard);
  return i ? assignAlert(i.state, alertId, agency) : undefined;
}

export function escalateAlertInEngine(hazard: HazardMode, alertId: string) {
  const i = engines.get(hazard);
  return i ? escalateAlert(i.state, alertId) : undefined;
}

export function resolveAlertInEngine(hazard: HazardMode, alertId: string, note: string) {
  const i = engines.get(hazard);
  return i ? resolveAlert(i.state, alertId, note) : undefined;
}

export function snoozeAlertInEngine(hazard: HazardMode, alertId: string, minutes: number) {
  const i = engines.get(hazard);
  return i ? snoozeAlert(i.state, alertId, minutes) : undefined;
}

export function applyAlertActionInEngine(hazard: HazardMode, alertId: string, actionText: string, ownerAgency: string) {
  const i = engines.get(hazard);
  return i ? createFollowUpTask(i.state, alertId, actionText, ownerAgency) : undefined;
}

// ---- Assistance-request actions — each mutates the live engine state directly (never a second,
// DB-backed copy), and the route calling it broadcasts 'assistance.updated' immediately so every open
// tab reflects the change the same tick. ----

function engineRecordEvent(i: EngineInstance) {
  return (e: { kind: string; entityType: string; entityId?: string; data: Record<string, unknown> }) => {
    const full: SimulationEventRecord = { ...e, tick: i.state.tick, at: i.state.at };
    i.state.events.push(full);
    persistEvents(i.scenarioId, [full]).catch((err) => console.error('[engine] persistEvents (assistance)', i.hazard, err));
  };
}

export function createAssistanceRequestInEngine(
  hazard: HazardMode, incidentId: string, assistanceType: string, reason: string, priority: AlertSeverityValue,
  requestingAgency: string, requestedByRole: string,
) {
  const i = engines.get(hazard);
  return i ? createAssistanceRequest(i.state, incidentId, assistanceType, reason, priority, requestingAgency, requestedByRole, engineRecordEvent(i)) : undefined;
}

export function approveAssistanceRequestInEngine(hazard: HazardMode, requestId: string, approvedBy: string) {
  const i = engines.get(hazard);
  return i ? approveAssistanceRequest(i.state, requestId, approvedBy, engineRecordEvent(i)) : undefined;
}

export function requestNextAlternativeInEngine(hazard: HazardMode, previousRequestId: string) {
  const i = engines.get(hazard);
  return i ? requestNextAlternative(i.state, previousRequestId, engineRecordEvent(i)) : undefined;
}

// ---- Demo Mode — header toggle broadcast on every tick payload, plus the "Show rejected-request
// path" one-shot action the demo button fires. ----

export function setDemoModeInEngine(hazard: HazardMode, on: boolean): void {
  const i = engines.get(hazard);
  if (!i) return;
  i.state.demoMode = on;
  broadcastState(i);
}

/** Stages a scripted Rejected request plus its alternative on `incidentId`, so a presenter can show
 * the "suggest the next alternative" path on demand rather than waiting for the real 15% chance to
 * land. Independent of Demo Mode's own suppression of that chance — this always force-resolves. */
export function demoShowRejectedPathInEngine(hazard: HazardMode, incidentId: string, requestedByRole: string) {
  const i = engines.get(hazard);
  if (!i) return undefined;
  const incident = i.state.incidents.find((inc) => inc.id === incidentId);
  if (!incident) return undefined;
  const assistanceType = suggestedAssistanceType(incident.type);
  const rejected = createAssistanceRequest(
    i.state, incidentId, assistanceType, 'Demo: scripted rejected-request path', 'high', i.state.agencyNames[0], requestedByRole, engineRecordEvent(i),
  );
  if (!rejected) return undefined;
  forceAssistanceOutcome(i.state, rejected.id, 'rejected', engineRecordEvent(i), 'Demo: scripted rejection to show the alternative path.');
  const alternative = requestNextAlternative(i.state, rejected.id, engineRecordEvent(i));
  return { rejected: i.state.assistanceRequests.find((r) => r.id === rejected.id)!, alternative };
}
