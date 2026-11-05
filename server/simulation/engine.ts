import type { HazardMode, LatLng, NdrfTeam } from '@shared';
import {
  createInitialState, advanceTick, applyAdvisory as rulesApplyAdvisory, completeTask as rulesCompleteTask,
  deriveKpis, type SimulationState, type ScenarioBaseline, type SimulationEventRecord,
} from '@simulation';
import { env } from '../config.js';
import { broadcast } from '../plugins/websocket.js';
import { loadBaselineFromDb } from '../lib/scenarioRepo.js';
import { persistKpiSnapshots, persistStateSnapshot, persistEvents, clearSimulationHistory } from './persistence.js';

const HAZARDS: HazardMode[] = ['cyclone', 'flood', 'landslide', 'seismic'];
const KPI_PERSIST_EVERY_TICKS = 10;
const SNAPSHOT_PERSIST_EVERY_TICKS = 30;
export type EngineSpeed = 1 | 10 | 60;

export interface EngineInstance {
  hazard: HazardMode;
  scenarioId: string;
  baseline: ScenarioBaseline;
  state: SimulationState;
  speed: EngineSpeed;
  paused: boolean;
  frozen: boolean;
  moverProgress: Map<string, number>;
}

const engines = new Map<HazardMode, EngineInstance>();
let timer: ReturnType<typeof setInterval> | null = null;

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

/** Advances every moving-asset marker one step along its fixed path — ported from the retired simClock.ts. */
function advanceMovers(instance: EngineInstance) {
  for (const m of instance.baseline.movingAssets) {
    const prev = instance.moverProgress.get(m.id) ?? 0;
    instance.moverProgress.set(m.id, (prev + 0.01) % 1);
  }
}

export function getMoverPositions(hazard: HazardMode): Record<string, LatLng> {
  const instance = engines.get(hazard);
  if (!instance) return {};
  const out: Record<string, LatLng> = {};
  for (const m of instance.baseline.movingAssets) {
    out[m.id] = interpolate(m.path, instance.moverProgress.get(m.id) ?? 0);
  }
  return out;
}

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

/** Builds (or returns the existing) engine instance for a hazard, without starting its tick interval — safe to call from tests. */
export async function ensureEngine(hazard: HazardMode): Promise<EngineInstance | null> {
  const existing = engines.get(hazard);
  if (existing) return existing;
  const loaded = await loadBaselineFromDb(hazard);
  if (!loaded) return null;
  const seed = `${hazard}-v1`;
  const state = createInitialState(hazard, loaded.baseline, seed);
  const instance: EngineInstance = {
    hazard, scenarioId: loaded.scenarioId, baseline: loaded.baseline, state, speed: 1, paused: false, frozen: false, moverProgress: new Map(),
  };
  engines.set(hazard, instance);
  // A fresh in-memory lifetime restarts tick numbering at 0 — any SimulationEvent/SimulationSnapshot
  // rows from a previous server lifetime would otherwise collide with (and duplicate in) this run's.
  await clearSimulationHistory(loaded.scenarioId).catch((err) => console.error('[engine] clearSimulationHistory', hazard, err));
  return instance;
}

/** The payload shape every WS message (connect-snapshot, per-tick, and control-change) shares, so the client applies all three identically. */
export function tickPayload(instance: EngineInstance, events: SimulationEventRecord[] = []) {
  return {
    tick: instance.state.tick,
    at: instance.state.at,
    kpis: deriveKpis(instance.state),
    positions: getMoverPositions(instance.hazard),
    ndrfPositions: Object.fromEntries(instance.state.ndrfTeams.map((t) => [t.id, t.pos])),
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
  let tickEvents: SimulationEventRecord[] = [];
  for (let i = 0; i < instance.speed; i++) {
    const result = advanceTick(instance.state);
    instance.state = result.state;
    tickEvents = tickEvents.concat(result.events);
    driftSensors(instance);
    advanceMovers(instance);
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
  }, 1000);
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

export async function resetEngine(hazard: HazardMode): Promise<EngineInstance | null> {
  const loaded = await loadBaselineFromDb(hazard);
  if (!loaded) return null;
  const seed = `${hazard}-v1-${Date.now()}`;
  const state = createInitialState(hazard, loaded.baseline, seed);
  const instance: EngineInstance = {
    hazard, scenarioId: loaded.scenarioId, baseline: loaded.baseline, state, speed: 1, paused: false, frozen: false, moverProgress: new Map(),
  };
  engines.set(hazard, instance);
  await clearSimulationHistory(loaded.scenarioId).catch((err) => console.error('[engine] clearSimulationHistory', hazard, err));
  broadcastState(instance);
  return instance;
}

// ---- Mutation primitives HTTP routes call so the live state (and anything derived from it) updates within one tick ----

export function applyAdvisoryToEngine(hazard: HazardMode, kpiKey: string): void {
  const i = engines.get(hazard);
  if (i) rulesApplyAdvisory(i.state, kpiKey, i.state.tick);
}

/** A specific asset (matched by its real Postgres id) moves out of Available — mirrors the AssetRequest approval route's DB write. */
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
