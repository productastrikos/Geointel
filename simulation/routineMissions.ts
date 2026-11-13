import { haversineKm, interpolatePath } from './geo.js';
import { PHASE_TICKS, scenarioPhase, type ScenarioPhase } from './realism.js';
import type { SimulationState, LiveRoutineMission, LiveMover, LiveAsset } from './types.js';
import type { MovingAsset } from '@shared';

// Same compressed scale `assistance.ts`/`rules.ts` use (duplicated rather than imported, to avoid a
// routineMissions.ts <-> rules.ts circular import — rules.ts is the one that calls into this file).
const TICKS_PER_SIMULATED_HOUR = 400 / 72;
const STOCK_CONSUME_FLOOR = 4;

/** At least this many real inventory assets stay Deployed/En-route on a routine run at any time, from
 * Peak response onward (and through every later fresh wave, since this simply never stops trying once
 * past that tick) — the map is never static during a demo. */
const MIN_ACTIVE_ROUTINE_MISSIONS = 3;
/** How many people one routine run's rescue/relief effect can resolve — deliberately modest so these
 * background runs never race ahead of or duplicate what a real dispatched assistance mission does. */
const ROUTINE_MISSION_CAPACITY = 15;
const ROUTINE_STOCK_CONSUME_PCT = 1.2;
/** A generous floor so a short hop never completes in an eyeblink — keeps the glide visible. */
const MIN_LEG_TICKS = 25;

type RecordEventFn = (e: { kind: string; entityType: string; entityId?: string; data: Record<string, unknown> }) => void;

/** Real inventory categories plausible as a dispatchable mobile unit — excludes pure consumables/stock
 * (Relief's food/tarpaulins), comms kit and stationary plant (generators, pumps), which never leave base. */
const ROUTINE_ELIGIBLE_CATEGORY = /boat|air|transport|logistics|medical|equipment|specialist/i;

/**
 * An asset can be picked up for a routine run if it's a plausible mobile unit, isn't already the
 * subject of a real in-flight assistance mission (about to get its own mover from `assistance.ts`),
 * and has no mover of its own right now. Deliberately includes assets the seed fixtures themselves
 * start as `Deployed`/`En-route` flavour (most of a scenario's roster, by design) — those sit frozen
 * at their base position with no real mover behind them until something like this adopts them, which
 * is exactly the "map looks static" gap this feature closes. `Under repair` is the only status this
 * never touches.
 */
function isEligibleForRoutineDispatch(state: SimulationState, asset: LiveAsset): boolean {
  if (asset.neverCycle || asset.moverId || asset.status === 'Under repair') return false;
  if (!ROUTINE_ELIGIBLE_CATEGORY.test(asset.category)) return false;
  const tiedToAssistance = state.assistanceRequests.some(
    (r) => r.assignedResourceId === asset.id && (r.status === 'approved' || r.status === 'mobilising' || r.status === 'deployed'),
  );
  return !tiedToAssistance;
}

function routineMoverKind(category: string): MovingAsset['kind'] {
  if (/helicopter|air/i.test(category)) return 'helicopter';
  if (/boat/i.test(category)) return 'boat';
  if (/logistics|specialist|medical/i.test(category)) return 'team';
  return 'vehicle';
}

function routineSpeedKmH(kind: MovingAsset['kind']): number {
  if (kind === 'helicopter') return 150;
  if (kind === 'boat') return 22;
  if (kind === 'team') return 4;
  return 32;
}

/** Task wording must fit the phase (brief: no "rescue" language before Impact — in Warning this is
 * pre-positioning/evacuation support/recce, not a rescue, since nothing has happened yet). */
function missionLabel(kind: MovingAsset['kind'], targetKind: 'village' | 'camp', phase: ScenarioPhase): string {
  const isWarning = phase === 'warning';
  if (kind === 'helicopter') return isWarning ? 'Helicopter recce' : 'Helicopter airlift';
  if (kind === 'boat') return isWarning ? 'Boat pre-positioning run' : 'Boat rescue run';
  if (kind === 'team') return isWarning ? 'Evacuation support relay' : 'Porter / medical relay';
  return targetKind === 'camp' ? 'Relief delivery' : 'Supply run';
}

interface RoutineTarget {
  id: string;
  name: string;
  pos: [number, number];
  kind: 'village' | 'camp';
}

/** Trucks/porter-team runs prefer the neediest relief camp (deliver supplies where people already
 * are); boats/helicopters prefer a currently cut-off village (the airlift/boat-rescue use case);
 * everything else — and the fallback when no camp/cut-off village exists — goes to whichever village
 * still has unresolved missing/stranded people, so a routine mission is never sent somewhere pointless. */
function pickRoutineTarget(state: SimulationState, kind: MovingAsset['kind']): RoutineTarget | undefined {
  if (kind === 'vehicle' || kind === 'team') {
    const camp = [...state.reliefCamps]
      .filter((c) => c.occupancy > 0)
      .sort((a, b) => b.occupancy / b.capacity - a.occupancy / a.capacity)[0];
    if (camp) return { id: camp.id, name: camp.name, pos: camp.pos, kind: 'camp' };
  }
  if (kind === 'helicopter' || kind === 'boat') {
    const cutoff = [...state.villages].filter((v) => v.cutOff).sort((a, b) => b.population - a.population)[0];
    if (cutoff) return { id: cutoff.id, name: cutoff.name, pos: cutoff.pos, kind: 'village' };
  }
  const needy = [...state.villages]
    .filter((v) => v.population > 0 && (v.missing > 0 || v.population - v.evacuated - v.rescued > 0))
    .sort((a, b) => {
      const scoreA = a.missing + Math.max(0, a.population - a.evacuated - a.rescued);
      const scoreB = b.missing + Math.max(0, b.population - b.evacuated - b.rescued);
      return scoreB - scoreA;
    })[0];
  if (needy) return { id: needy.id, name: needy.name, pos: needy.pos, kind: 'village' };
  return undefined;
}

/** Same ration-aware draw-down `rules.ts`' own `consumeStock` uses, duplicated locally (see the
 * circular-import note above) so a relief/supply run's stock draw never pushes a stock below the
 * same emergency floor every other consumer respects. */
function consumeRoutineStock(state: SimulationState, stockId: string, pctPoints: number) {
  const s = state.stock.find((x) => x.id === stockId);
  if (!s || s.pct <= STOCK_CONSUME_FLOOR) return;
  const rationFactor = s.pct < 20 ? 0.3 : s.pct < 40 ? 0.6 : 1;
  const amount = Math.min(pctPoints * rationFactor, s.pct - STOCK_CONSUME_FLOOR);
  if (amount <= 0) return;
  s.consumedUnits += amount;
  s.pct = Math.max(STOCK_CONSUME_FLOOR, s.pct - amount);
  s.hoursLeft = Math.max(0, s.hoursLeft - amount * 0.2);
}

/** The only way a routine run changes village counts — rescued up, missing/stranded down, same
 * monotonic ledger every other rescue/evacuation rule already respects. */
function applyRoutineVillageEffect(state: SimulationState, villageId: string) {
  const v = state.villages.find((x) => x.id === villageId);
  if (!v) return;
  let remaining = ROUTINE_MISSION_CAPACITY;
  const giveMissing = Math.min(remaining, v.missing);
  v.missing -= giveMissing;
  v.rescued += giveMissing;
  remaining -= giveMissing;
  if (remaining > 0) {
    const stranded = Math.max(0, v.population - v.evacuated - v.rescued);
    const giveStranded = Math.min(remaining, stranded);
    v.rescued += giveStranded;
  }
}

function releaseRoutineAsset(state: SimulationState, mission: LiveRoutineMission) {
  const asset = state.assets.find((a) => a.id === mission.assetId);
  if (asset) { asset.status = 'Available'; asset.moverId = undefined; }
  state.movers = state.movers.filter((m) => m.id !== mission.moverId);
}

/**
 * The engine's own background dispatcher — never user-initiated, unlike `AssistanceRequest` (which
 * this never touches). From the hazard's own Peak response tick onward (and through every later fresh
 * wave, since this simply keeps trying every tick past that point), it keeps at least
 * `MIN_ACTIVE_ROUTINE_MISSIONS` real inventory assets out on a routine run — relief trucks to camps,
 * boats/helicopters to cut-off or needy villages, porter/medical teams on foot — so the Resources map
 * is never static during an unattended demo. Each run sets the SAME `asset.status`/`asset.moverId`
 * fields a manual assistance dispatch does (so the table, the map marker and the tri-service/AAR
 * mission-outcome tables all read one truth), consumes a little real stock for supply-flavoured runs,
 * and returns the asset to Available on completion.
 */
export function advanceRoutineMissions(state: SimulationState, recordEvent: RecordEventFn): void {
  if (state.tick < PHASE_TICKS[state.hazard].peak_response) return;

  for (const mission of state.routineMissions) {
    if (mission.status === 'completed') continue;
    const mover = state.movers.find((m) => m.id === mission.moverId);
    if (!mover) continue;
    const elapsed = state.tick - mission.legStartedAtTick;
    if (elapsed < mission.legTicks) {
      mover.progress = Math.min(1, elapsed / mission.legTicks);
      mover.pos = interpolatePath(mover.path, mover.progress);
      continue;
    }
    if (mission.status === 'en_route') {
      if (mission.targetKind === 'village') applyRoutineVillageEffect(state, mission.targetId);
      if (mission.stockId) consumeRoutineStock(state, mission.stockId, ROUTINE_STOCK_CONSUME_PCT);
      mission.status = 'returning';
      mission.legStartedAtTick = state.tick;
      mover.path = [mover.path[mover.path.length - 1], mission.originPos];
      mover.progress = 0;
      mover.pos = mover.path[0];
      recordEvent({ kind: 'routine_mission.arrived', entityType: 'RoutineMission', entityId: mission.id, data: { targetId: mission.targetId } });
    } else {
      mission.status = 'completed';
      mission.completedAtTick = state.tick;
      mission.outcome = 'success';
      releaseRoutineAsset(state, mission);
      recordEvent({ kind: 'routine_mission.completed', entityType: 'RoutineMission', entityId: mission.id, data: { assetId: mission.assetId } });
    }
  }

  const activeCount = state.routineMissions.filter((m) => m.status !== 'completed').length;
  let need = MIN_ACTIVE_ROUTINE_MISSIONS - activeCount;
  let guard = 0;
  while (need > 0 && guard < 10) {
    guard += 1;
    const asset = state.assets.find((a) => isEligibleForRoutineDispatch(state, a));
    if (!asset) break;
    const kind = routineMoverKind(asset.category);
    const target = pickRoutineTarget(state, kind);
    if (!target) break;

    const distanceKm = haversineKm(asset.pos, target.pos);
    const speed = routineSpeedKmH(kind);
    const legTicks = Math.max(MIN_LEG_TICKS, Math.round((distanceKm / speed) * TICKS_PER_SIMULATED_HOUR));

    state.routineMissionSeq += 1;
    const id = `routine-${state.routineMissionSeq}`;
    const moverId = `routine-mover-${id}`;
    const mover: LiveMover = { id: moverId, kind, name: asset.name, path: [asset.pos, target.pos], progress: 0, pos: asset.pos };
    state.movers.push(mover);

    asset.status = 'Deployed';
    asset.moverId = moverId;
    asset.deployedAtTick = state.tick;
    const stockId = kind === 'vehicle' || kind === 'team' ? state.stock.find((s) => /food|water/i.test(s.name))?.id : undefined;

    const mission: LiveRoutineMission = {
      id, label: missionLabel(kind, target.kind, scenarioPhase(state)), visualKind: kind, assetId: asset.id, assetName: asset.name, moverId,
      originPos: asset.pos, targetId: target.id, targetName: target.name, targetKind: target.kind, stockId,
      status: 'en_route', startedAtTick: state.tick, legStartedAtTick: state.tick, legTicks,
    };
    state.routineMissions.push(mission);
    recordEvent({ kind: 'routine_mission.dispatched', entityType: 'RoutineMission', entityId: id, data: { assetId: asset.id, targetId: target.id, label: mission.label } });
    need -= 1;
  }
}
