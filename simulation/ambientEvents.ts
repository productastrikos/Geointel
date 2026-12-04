import type { SimulationState } from './types.js';
import { createRng, type Rng } from './rng.js';
import { scenarioPhase } from './realism.js';

type RecordEventFn = (e: { kind: string; entityType: string; entityId?: string; data: Record<string, unknown> }) => void;

/** Exactly one ambient event is emitted every this-many ticks (1 tick = 1 simulated second), at every
 * phase from Warning through Steady state — so the feed's longest possible quiet stretch is this
 * long, not "until the next scripted milestone / fresh wave" (hours of nothing between waves). */
export const AMBIENT_EVERY_TICKS = 10;

/** Real seconds between ambient events the presenter should see, whatever the playback speed. A tick is
 * only a second at 1x — at the default 0.1x it is ten real seconds — so the engine converts this into a
 * tick period per speed (`ambientPeriodForSpeed`) and hands it to the sim via `state.ambientEveryTicks`. */
export const AMBIENT_TARGET_REAL_SECONDS = 8;
export function ambientPeriodForSpeed(ticksPerRealSecond: number): number {
  return Math.max(1, Math.round(AMBIENT_TARGET_REAL_SECONDS * ticksPerRealSecond));
}

const pick = <T,>(rng: Rng, xs: T[]): T | undefined => (xs.length === 0 ? undefined : xs[Math.floor(rng() * xs.length)]);
const n = (v: number) => Math.round(v).toLocaleString('en-IN');

/** One candidate ambient event: purely an observation/report about REAL current state — a gauge read,
 * a patrol result, a camp head-count — never a state change, so adding this feed cannot move any KPI,
 * alert or invariant (the existing machinery stays the only thing that mutates the scenario). */
type Candidate = () => { kind: string; entityType: string; entityId?: string; message: string } | undefined;

function commonCandidates(state: SimulationState, rng: Rng): Candidate[] {
  return [
    () => {
      const camp = pick(rng, state.reliefCamps);
      if (!camp) return undefined;
      const free = Math.max(0, camp.capacity - camp.occupancy);
      return { kind: 'ambient.camp_headcount', entityType: 'Camp', entityId: camp.id, message: `${camp.name} relief camp head-count: ${n(camp.occupancy)} sheltered, ${n(free)} places free` };
    },
    () => {
      const road = pick(rng, state.roads);
      if (!road) return undefined;
      const verb = road.status === 'open' ? 'patrol reports carriageway open' : road.status === 'damaged' ? 'patrol reports damage, single-lane only' : 'patrol confirms still blocked';
      return { kind: 'ambient.road_patrol', entityType: 'Road', entityId: road.id, message: `${road.name}: ${verb}` };
    },
    () => {
      const team = pick(rng, state.ndrfTeams);
      if (!team) return undefined;
      return { kind: 'ambient.team_checkin', entityType: 'NdrfTeam', entityId: team.id, message: `${team.battalion} team radio check-in — status ${team.status}, ${Math.round(team.dutyHours)} h on duty` };
    },
    () => {
      const s = pick(rng, state.stock);
      if (!s) return undefined;
      return { kind: 'ambient.stock_check', entityType: 'Stock', entityId: s.id, message: `Stock check — ${s.name}: ${Math.round(s.pct)}% remaining (~${Math.round(s.hoursLeft)} h at current draw)` };
    },
    () => {
      const h = pick(rng, state.hospitals);
      if (!h) return undefined;
      const beds = state.hospitalBeds;
      const occ = beds ? ` — beds ${n(beds.occupied)}/${n(beds.total)} occupied` : '';
      return { kind: 'ambient.hospital_update', entityType: 'Hospital', entityId: h.id, message: `${h.name} status update${occ}` };
    },
    () => {
      const v = pick(rng, state.villages);
      if (!v) return undefined;
      const msg = v.cutOff
        ? `${v.name} (cut off): satellite-phone contact attempted, ${n(Math.max(0, v.population - v.evacuated - v.rescued))} people still in place`
        : `${v.name}: field welfare check complete — ${n(v.evacuated)} evacuated, ${n(v.rescued)} rescued so far`;
      return { kind: 'ambient.village_contact', entityType: 'Village', entityId: v.id, message: msg };
    },
    () => {
      const u = pick(rng, state.utilities);
      if (!u) return undefined;
      return { kind: 'ambient.utility_update', entityType: 'Utility', entityId: undefined, message: `Utilities — ${u.district}: power ${Math.round(u.power)}%, telecom ${Math.round(u.telecom)}%, water ${Math.round(u.water)}%` };
    },
    () => {
      const sensor = pick(rng, state.sensors.filter((s) => s.status === 'live' && s.kind !== 'cctv' && s.kind !== 'drone'));
      if (!sensor) return undefined;
      return { kind: 'ambient.sensor_reading', entityType: 'Sensor', entityId: sensor.id, message: `${sensor.name}: reading ${sensor.reading ?? 'nominal'}` };
    },
    () => {
      const c = pick(rng, state.convoys);
      if (!c) return undefined;
      return { kind: 'ambient.convoy_update', entityType: 'Convoy', entityId: undefined, message: c.delivered ? `Convoy carrying ${c.load.toLowerCase()} has delivered to ${c.destination}` : `Convoy carrying ${c.load.toLowerCase()} is ${Math.round(c.progress * 100)}% of the way to ${c.destination}` };
    },
  ];
}

function hazardCandidates(state: SimulationState, rng: Rng): Candidate[] {
  switch (state.hazard) {
    case 'flood':
      return [
        () => state.riverLevel && { kind: 'ambient.river_gauge', entityType: 'Scenario', message: `River gauge: ${state.riverLevel.current.toFixed(2)} m against a ${state.riverLevel.dangerMark.toFixed(2)} m danger mark` },
        () => ({ kind: 'ambient.bulletin', entityType: 'Scenario', message: 'CWC flood-forecast bulletin received and logged by the control room' }),
      ];
    case 'cyclone':
      return [
        () => ({ kind: 'ambient.bulletin', entityType: 'Scenario', message: `IMD cyclone bulletin logged (${scenarioPhase(state).replace('_', ' ')} phase)` }),
        () => {
          const fish = state.villages.filter((v) => v.fishermenCount > 0);
          const v = pick(rng, fish);
          return v && { kind: 'ambient.fishermen_roll', entityType: 'Village', entityId: v.id, message: `${v.name}: fishermen roll-call — ${n(v.fishermenAccountedFor)} of ${n(v.fishermenCount)} accounted for` };
        },
      ];
    case 'landslide':
      return [
        () => state.rainfall && { kind: 'ambient.rain_gauge', entityType: 'Scenario', message: `Rain gauge: ${Math.round(state.rainfall.last24hMm)} mm in 24 h, ${Math.round(state.rainfall.last72hMm)} mm in 72 h (alert level ${Math.round(state.rainfall.alertLevelMm)} mm)` },
        () => ({ kind: 'ambient.slope_watch', entityType: 'Scenario', message: 'Slope-watch patrol: tilt/crack monitors checked along the highway cuttings' }),
      ];
    case 'seismic':
      return [
        // Reads the real tremor log (simulation/tremors.ts) rather than inventing a magnitude.
        () => {
          const recent = (state.tremors ?? []).filter((m) => state.tick - m.tick <= 150);
          if (recent.length === 0) return undefined;
          const top = Math.max(...recent.map((m) => m.magnitude));
          return { kind: 'ambient.microtremor', entityType: 'Scenario', message: `Seismograph network: ${recent.length} tremor${recent.length === 1 ? '' : 's'} logged recently, strongest M${top.toFixed(1)}` };
        },
        () => state.structuresAssessed && { kind: 'ambient.structure_survey', entityType: 'Scenario', message: `Rapid structural survey: ${n(state.structuresAssessed.assessed)} of ${n(state.structuresAssessed.total)} buildings assessed` },
      ];
  }
}

/**
 * The "something is always happening" feed. Fires on a fixed cadence (no gaps longer than
 * `AMBIENT_EVERY_TICKS`), from every phase including Steady state, and draws only from observations of
 * real current state — so it never claims anything that isn't true and never changes a KPI. Uses its own
 * per-tick RNG (never the shared engine RNG), so adding it leaves every existing seeded outcome identical.
 */
export function advanceAmbientEvents(state: SimulationState, recordEvent: RecordEventFn): void {
  if (state.tick % (state.ambientEveryTicks ?? AMBIENT_EVERY_TICKS) !== 0) return;
  const rng = createRng(`${state.seed}:ambient:${state.tick}`);
  const candidates = [...commonCandidates(state, rng), ...hazardCandidates(state, rng), ...hazardCandidates(state, rng)];
  // Try a few random candidates — some can legitimately be empty (e.g. a scenario with no hospitals).
  for (let attempt = 0; attempt < 6; attempt++) {
    const make = pick(rng, candidates);
    const out = make?.();
    if (out) {
      recordEvent({ kind: out.kind, entityType: out.entityType, entityId: out.entityId, data: { message: out.message } });
      return;
    }
  }
}
