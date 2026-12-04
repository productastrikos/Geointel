import { createRng, rngInt, type Rng } from './rng.js';
import { getScriptedEvents, setRoadStatus } from './events.js';
import { interpolatePath, moveToward, haversineKm, pointToPolylineDistanceKm } from './geo.js';
import { advanceAlerts } from './alerts.js';
import { reportIncident, recomputeIncidents } from './incidents.js';
import { advanceAssistanceRequests } from './assistance.js';
import { advanceAutoAssistance } from './autoAssistance.js';
import { advanceRoutineMissions } from './routineMissions.js';
import { advanceAmbientEvents } from './ambientEvents.js';
import { advanceTremors } from './tremors.js';
import { advanceRainfallThreshold } from './rainfallThreshold.js';
import {
  chase, gaussianBump, logisticProgress, nearestDistrictFactor, omoriRate, sampleGutenbergRichter,
  cycloneWindSpeedKmh, WAVE_INTERVAL_TICKS, WAVE_JITTER_TICKS, scenarioPhase,
} from './realism.js';
import { roadClearanceHoursRemaining } from './roadClearance.js';
import { deriveHumanitarianNeeds } from './humanitarianNeeds.js';
import { recordCoreTileHistory } from './coreTiles.js';
import type { SimulationState, SimulationEventRecord, AdvanceResult, LiveVillage, LiveMover } from './types.js';
import type { LatLng } from '@shared';

/** Ground movers' speed while the roads ahead of them are open. */
const NDRF_SPEED_KM_PER_TICK = 0.15;

// Shared inflection ticks the continuous dynamics below are anchored to — the same ticks the
// scripted events in events.ts use, so the event log's narrative markers and the smooth curves
// driving the numbers always agree on when things happened.
const CYCLONE_WARNING_TICK = 20;
const CYCLONE_LANDFALL_TICK = 180;
// Chained lag (laggedRain then current chasing a laggedRain-driven target) pushes the river's own
// real peak roughly 130 ticks after this — tuned so the hydrograph is still above the danger mark
// (115-140%) through Peak response (flood's own PHASE_TICKS.peak_response = 350), not already
// receding back toward normal by then.
const FLOOD_RAIN_PEAK_TICK = 280;
const LANDSLIDE_CLEARANCE_START_TICK = 300;

const SECONDS_PER_HOUR = 3600;
/** This scenario's own compressed time scale (same ratio `seismicRescueEfficacy`'s "72 hours" over
 * ~400 ticks uses): roughly how many ticks stand in for one simulated hour. */
const TICKS_PER_SIMULATED_HOUR = 400 / 72;
const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

/** A pure function of `tick` (never wall-clock) — required for deterministic replay.
 *
 * KNOWN INCONSISTENCY (brief follow-up §6, investigated not fixed): this is 1 tick = 1 real second,
 * a different scale from `TICKS_PER_SIMULATED_HOUR` above, which every duration/ETA in this file
 * uses. That mismatch is why, right after a jump-to-phase, the header can show e.g. "PHASE: RECOVERY"
 * (days in, by `realism.ts`'s own `PHASE_TICKS`) beside a clock reading only minutes past the
 * scenario's start. Rescaling istAt to match TICKS_PER_SIMULATED_HOUR looks like the obvious fix and
 * was tried — but it breaks real KPI correctness: `server/modules/kpis/kpiInsight.ts`'s horizon
 * windows (e.g. "24H") are computed in real wall-clock ms against each KPI's own recorded history,
 * and several catalogued KPIs (confirmed via `server/test/kpiConsistency.test.ts` failing after the
 * rescale: total_missions_conducted, relief_missions) sum discrete events *within that window*
 * rather than reading a live running total. Rescaling the clock shrinks "24H" from ~86,400 ticks to
 * ~133 ticks, silently dropping real completed missions out of the window and making the card
 * disagree with the live engine — a worse, correctness bug, not just a cosmetic one. Fixing this
 * properly needs the horizon-window math in kpiInsight.ts reworked in step with any clock rescale,
 * with full DB-backed regression coverage — too large a change to make safely the night before a
 * demo. Left as-is and documented rather than shipped half-fixed. */
function istAt(tick: number): string {
  return new Date(SIM_EPOCH_MS + tick * 1000 + 5.5 * 3600 * 1000).toISOString().replace('Z', '+05:30');
}

function recomputeCampOccupancy(state: SimulationState) {
  for (const camp of state.reliefCamps) {
    camp.occupancy = Object.values(camp.assignedFrom).reduce((sum, n) => sum + n, 0);
  }
}

/** Camp occupancy only ever climbed (`assignEvacueesToCamps` below is the one way in, and nothing
 * released anyone) — flat-pinned at a ceiling once full, never easing even deep into a 24h+ run. This
 * is the one way out: a small per-tick chance some of a village's sheltered people resettle home once
 * it's genuinely safe to, modelled on the same "own independently-seeded stream" convention as the
 * other probabilistic rules above. Deliberately does NOT touch `village.evacuated` (several other rules
 * rely on it only ever rising — see `applyFreshWaveToVillages`'s own comment); it only reduces how many
 * of those already-evacuated people are still actually in a camp right now. */
function advanceShelterResettlement(state: SimulationState) {
  if (state.reliefCamps.length === 0) return;
  // Not while the risk itself is still rising/landfall is ongoing (warning/impact) — only once the
  // scenario is at least at Peak response, matching "don't release people mid-peak-response from a
  // cyclone shelter while landfall is still ongoing" as the floor, not the ceiling, of when it's safe.
  const phase = scenarioPhase(state);
  if (phase === 'warning' || phase === 'impact') return;
  const rng = createRng(`${state.seed}:${state.tick}:shelter-resettlement`);
  let changed = false;
  for (const camp of state.reliefCamps) {
    for (const villageId of Object.keys(camp.assignedFrom)) {
      const have = camp.assignedFrom[villageId];
      if (have <= 0) continue;
      if (rng() >= 0.01) continue;
      const release = Math.max(1, Math.round(have * 0.05));
      camp.assignedFrom[villageId] = Math.max(0, have - release);
      changed = true;
    }
  }
  if (changed) recomputeCampOccupancy(state);
}

/** `state.cutoffVillages` (the table/map/NDRF-routing list) is derived fresh from `state.villages`'
 * own per-village `cutOff` flag every tick — a village no longer needs a separate, independently-
 * drifting "cutoff village" record; it either is one right now or it isn't, by the same real
 * road-connectivity truth the KPI card, the alerts and the map all read. */
function recomputeCutoffVillages(state: SimulationState) {
  state.cutoffVillages = state.villages
    .filter((v) => v.cutOff)
    .map((v) => ({
      id: v.id, name: v.name, pos: v.pos, access: 'road' as const,
      people: Math.max(0, v.population - v.evacuated - v.rescued), etaHrs: v.etaHrs,
    }));
}

/** Assigns newly evacuated-but-unassigned people to the nearest under-capacity camp — the only way `camp.occupancy` ever changes. */
function assignEvacueesToCamps(state: SimulationState) {
  if (state.reliefCamps.length === 0) return;
  // Defensive clamp: nobody in a camp who wasn't evacuated from somewhere. Guards the invariant even
  // if some other rule ever revises a village's `evacuated` figure in a way this function's own
  // bookkeeping didn't see coming — clamps the TOTAL assigned from a village across every camp (not
  // just one camp's own share), since a village can be split across more than one camp.
  for (const village of state.villages) {
    const assignedAcrossCamps = state.reliefCamps.reduce((s, c) => s + (c.assignedFrom[village.id] ?? 0), 0);
    if (assignedAcrossCamps <= village.evacuated) continue;
    let excess = assignedAcrossCamps - village.evacuated;
    for (const camp of state.reliefCamps) {
      if (excess <= 0) break;
      const have = camp.assignedFrom[village.id] ?? 0;
      const take = Math.min(have, excess);
      if (take > 0) { camp.assignedFrom[village.id] = have - take; excess -= take; }
    }
  }
  recomputeCampOccupancy(state);
  for (const village of state.villages) {
    const alreadyAssigned = state.reliefCamps.reduce((sum, c) => sum + (c.assignedFrom[village.id] ?? 0), 0);
    const unassigned = village.evacuated - alreadyAssigned;
    if (unassigned <= 0) continue;
    // Nearest under-capacity camp (Fix Round F item 4) — this used to sort by lowest occupancy
    // RATIO instead, which always tops up whichever camp is most empty by percentage regardless of
    // distance; repeated every tick, that's a water-levelling effect that drags every camp in a
    // hazard toward the same fill ratio (confirmed: all 3 cyclone camps converging on 21%, all 3
    // flood camps on 35%), the opposite of the "nearest under-capacity camp" this function's own doc
    // comment already claimed. Occupancy is recomputed after every single assignment (not just once
    // at the end), so a camp's remaining room is always current even when several villages are
    // assigned within the same tick.
    const withRoom = state.reliefCamps.filter((c) => c.occupancy < c.capacity);
    const camp = (withRoom.length > 0 ? withRoom : state.reliefCamps)
      .reduce((a, b) => (haversineKm(village.pos, b.pos) < haversineKm(village.pos, a.pos) ? b : a));
    const room = Math.max(0, camp.capacity - camp.occupancy);
    const give = Math.min(unassigned, room);
    if (give <= 0) continue;
    camp.assignedFrom[village.id] = (camp.assignedFrom[village.id] ?? 0) + give;
    recomputeCampOccupancy(state);
  }
}

/** Consumption never draws a stock item below this — an emergency reserve a real depot always holds
 * back, not a number the ledger can ever actually reach zero through ordinary use. */
const STOCK_CONSUME_FLOOR = 4;

/** Only way `stock.pct` ever falls — keeps a ledger so "fell only through recorded consumption" is
 * checkable, not just asserted. Rationing: as a stock gets low, less of it is drawn down per event
 * (representing the depot deliberately slowing issue rate), and the floor above means consumption
 * alone can never produce the "0%, impossible value" reading that used to fire false alerts. */
function consumeStock(state: SimulationState, stockId: string, pctPoints: number) {
  const s = state.stock.find((x) => x.id === stockId);
  if (!s) return;
  if (s.pct <= STOCK_CONSUME_FLOOR) return;
  const rationFactor = s.pct < 20 ? 0.3 : s.pct < 40 ? 0.6 : 1;
  const amount = Math.min(pctPoints * rationFactor, s.pct - STOCK_CONSUME_FLOOR);
  if (amount <= 0) return;
  s.consumedUnits += amount;
  s.pct = Math.max(STOCK_CONSUME_FLOOR, s.pct - amount);
  s.hoursLeft = Math.max(0, s.hoursLeft - amount * 0.2);
}

/** Only way `stock.pct` ever rises. */
function deliverStock(state: SimulationState, stockId: string, pctPoints: number) {
  const s = state.stock.find((x) => x.id === stockId);
  if (!s) return;
  s.deliveredUnits += pctPoints;
  s.pct = Math.min(100, s.pct + pctPoints);
  s.hoursLeft += pctPoints * 0.2;
}

function advanceDutyHoursAndConvoys(state: SimulationState, rng: Rng) {
  for (const team of state.ndrfTeams) {
    if (team.status === 'En-route' || team.status === 'On-site') team.dutyHours += 1 / SECONDS_PER_HOUR;
  }
  for (const convoy of state.convoys) {
    if (convoy.delivered) continue;
    convoy.progress = Math.min(1, convoy.progress + (convoy.delayed ? 0.5 : 1) / 300); // ~5 minutes of sim-ticks to arrive, half that while delayed
    if (convoy.progress >= 1) {
      convoy.delivered = true;
      const target = convoy.stockId !== undefined
        ? state.stock.find((s) => s.id === convoy.stockId)
        : state.stock[Math.floor(rng() * state.stock.length)];
      if (target) deliverStock(state, target.id, 5);
    }
  }
  for (const sortie of state.sorties) {
    if (sortie.completed < sortie.planned && rng() < 0.003) sortie.completed += 1;
  }
}

const SHORTAGE_THRESHOLD_PCT = 40;

/** Water/food/medical supplies get their own gentle, steady depletion curve (below) instead of this
 * random-chance drift — the Relief Supplies Cover brief (follow-up fix §3) asks for "a few days of
 * cover at Peak response, declining gradually", not whatever a 22%-per-tick random roll happens to
 * leave. Non-consumables (boats, tarpaulins, satellite phones, fuel...) keep the original drift. */
const CONSUMABLE_STOCK_PATTERN = /food|water|medic/i;

function advanceStockDrift(state: SimulationState, rng: Rng) {
  const nonConsumable = state.stock.filter((s) => !CONSUMABLE_STOCK_PATTERN.test(s.name));
  for (const s of nonConsumable) {
    if (rng() < 0.22) consumeStock(state, s.id, rng() * 0.22);
  }
  // Keeps "Resource shortages" from ever reading as fully resolved — a real disaster keeps at least
  // one item running tight at any given moment (rotating, as whichever item is lowest changes),
  // rather than every item drifting comfortably above the shortage line at once. Scoped to
  // non-consumables only, so this can never be the reason Relief Supplies Cover reads Red.
  if (nonConsumable.length > 0 && !nonConsumable.some((s) => s.pct < SHORTAGE_THRESHOLD_PCT)) {
    const lowest = [...nonConsumable].sort((a, b) => a.pct - b.pct)[0];
    consumeStock(state, lowest.id, Math.max(0, lowest.pct - (SHORTAGE_THRESHOLD_PCT - 2)));
  }
}

/** Water/food/medical cover's own full-stock reference, in hours — calibrated so Peak response
 * (~54-68 operational hours into the scripted timeline, hazard-dependent) lands at a few days of
 * cover remaining, not already critical (follow-up fix §3). Medicines is deliberately the lowest, so
 * it's believably the first item named by the Relief Supplies Cover tile without being a permanent,
 * from-minute-one crisis. Resupply convoys (`advanceStockReplenishment`) add hours back on delivery;
 * this is the ONLY thing that ever subtracts from a consumable's hours, at a constant real-time rate
 * (never a random spike), so the decline is always gradual. */
const CONSUMABLE_FULL_HOURS: { pattern: RegExp; hours: number }[] = [
  { pattern: /water/i, hours: 150 },
  { pattern: /food/i, hours: 140 },
  { pattern: /medic/i, hours: 120 },
];

function advanceConsumableStock(state: SimulationState) {
  for (const s of state.stock) {
    const full = CONSUMABLE_FULL_HOURS.find((c) => c.pattern.test(s.name))?.hours;
    if (full === undefined) continue;
    // Same floor every other stock mutation respects (`consumeStock`'s `STOCK_CONSUME_FLOOR`) — a
    // long enough run must never actually reach 0%, or "stock never bottoms out" (the invariant
    // longRun.test.ts checks over 8h/24h continuous runs) breaks.
    const floorHours = (STOCK_CONSUME_FLOOR / 100) * full;
    s.hoursLeft = Math.max(floorHours, s.hoursLeft - 1 / TICKS_PER_SIMULATED_HOUR);
    s.pct = Math.max(STOCK_CONSUME_FLOOR, Math.min(100, Math.round((s.hoursLeft / full) * 100)));
  }
}

const AUTO_RESUPPLY_TRIGGER_PCT = 35;
const MAX_INFLIGHT_RESUPPLY_CONVOYS = 2;

/** Stock's only other replenishment is the handful of convoys the fixture seeds once, each delivering
 * on arrival — once those are all `delivered`, nothing ever restocks again and every item drains to
 * its floor over a long enough run. This spawns a fresh, targeted resupply convoy (arriving on the
 * same lag as any other convoy) whenever the lowest-stock item is genuinely running low and no more
 * than a couple of resupplies are already in flight — so a shortage always gets a response, but not
 * an unlimited one. */
function advanceStockReplenishment(state: SimulationState, rng: Rng) {
  const lowest = [...state.stock].sort((a, b) => a.pct - b.pct)[0];
  if (!lowest || lowest.pct >= AUTO_RESUPPLY_TRIGGER_PCT) return;
  const inFlight = state.convoys.filter((c) => !c.delivered && c.stockId === lowest.id).length;
  if (inFlight >= MAX_INFLIGHT_RESUPPLY_CONVOYS) return;
  if (rng() >= 0.004) return;
  // From here on, the extra fields (destination/eta/quantity) draw from their own independently-seeded
  // stream rather than the tick's shared `rng` — this branch firing is rare and state-dependent, but
  // still shouldn't be able to perturb an unrelated rule's draw just because it happened to fire this
  // tick (see `advanceRoutineConvoys`'s doc comment for the bug this pattern avoids).
  const detailRng = createRng(`${state.seed}:${state.tick}:resupply-detail`);
  const origin = state.districts[0]?.name ?? 'District HQ';
  const destination = state.villages[Math.floor(detailRng() * state.villages.length)]?.name ?? origin;
  const pos: [number, number] = state.districts[0]?.center ?? [0, 0];
  const etaHoursTotal = 2 + Math.floor(detailRng() * 6);
  // A real arrival timestamp (same istAt scale every other convoy/seeded fixture uses), not a plain
  // "Nh" string — the UI's `new Date(c.eta)` needs a parseable ISO string, and a bare "6h" here used
  // to render as "Invalid Date" on every engine-created convoy (Operations & Logistics > Routes &
  // deliveries' convoy list).
  const resupplyEta = istAt(state.tick + Math.round(etaHoursTotal * TICKS_PER_SIMULATED_HOUR));
  state.convoys.push({
    id: `convoy-resupply-${state.tick}-${Math.floor(detailRng() * 1e6)}`, origin, destination, eta: resupplyEta, load: lowest.name,
    pos, progress: 0, delivered: false, stockId: lowest.id, quantity: rngInt(detailRng, 500, 4000), dispatchedAtTick: state.tick,
  });
}

const ROUTINE_CONVOY_MIN = 2;
const ROUTINE_CONVOY_MAX = 8;

/** Keeps "Pending deliveries" always showing a believable, changing set of in-transit convoys —
 * separate from `advanceStockReplenishment`'s emergency resupply, which only fires once stock is
 * genuinely low. Without this, the table sat empty for most of a run (no convoy at all) whenever
 * stock happened to be healthy.
 *
 * Draws from its own independently-seeded rng (not the tick's shared one) so adding or removing this
 * entirely-separate feature can never shift which random outcome any other, unrelated per-tick rule
 * happens to draw — the exact bug that once let this spawn logic accidentally auto-fulfil a request
 * meant to stay open, purely because it ran earlier in the tick and consumed draws first. */
function advanceRoutineConvoys(state: SimulationState) {
  if (state.stock.length === 0 || state.villages.length === 0) return;
  const rng = createRng(`${state.seed}:${state.tick}:routine-convoy`);
  const routine = state.convoys.filter((c) => !c.delivered && c.id.startsWith('convoy-routine-'));
  if (routine.length >= ROUTINE_CONVOY_MAX) return;
  const shouldSpawn = routine.length < ROUTINE_CONVOY_MIN || rng() < 0.012;
  if (!shouldSpawn) return;
  const stockItem = state.stock[Math.floor(rng() * state.stock.length)];
  const origin = state.districts[0]?.name ?? 'District HQ';
  const destination = state.villages[Math.floor(rng() * state.villages.length)].name;
  const pos: [number, number] = state.districts[0]?.center ?? [0, 0];
  const etaHoursTotal = 2 + Math.floor(rng() * 10);
  // Real arrival timestamp, same reasoning as advanceStockReplenishment's resupplyEta above.
  const routineEta = istAt(state.tick + Math.round(etaHoursTotal * TICKS_PER_SIMULATED_HOUR));
  state.convoys.push({
    id: `convoy-routine-${state.tick}-${Math.floor(rng() * 1e6)}`, origin, destination, eta: routineEta,
    load: stockItem.name, pos, progress: 0, delivered: false, stockId: stockItem.id,
    quantity: rngInt(rng, 200, 2500), dispatchedAtTick: state.tick, delayed: rng() < 0.15,
  });
}

const MAX_BLOCKED_ROAD_SHARE = 0.4;

/** Keeps "Blocked routes" alive for every hazard, not just landslide's own clearance mechanic: an
 * occasional fresh failure on a currently-open road (debris, a washout, a damaged culvert — real
 * ongoing risk during an active disaster) and a deterministic reopen once each blocked road's own
 * clearance countdown (`roadClearanceHoursRemaining`) reaches zero, so routes genuinely reopen AND
 * new ones genuinely fail over the course of a long run, instead of the table draining to empty and
 * staying there once the scripted/landslide-only mechanics are done. */
/** Held off until well after every hazard's own `peak_response` tick (the latest is cyclone's 380)
 * so this generic mechanism never reopens an onset-scripted blockage before the "mid-incident, not
 * fully resolved" boot state the Peak response checkpoint depends on — each hazard's own existing
 * clearance mechanic (landslide from tick 300, seismic from tick 400) already owns that early window. */
const ROAD_DISRUPTION_START_TICK = 500;

/** Same independent-rng rationale as `advanceRoutineConvoys` above — a separate seeded stream, not
 * the tick's shared one, so this purely-cosmetic feature can never perturb any other rule's draws. */
function advanceRoadDisruptions(state: SimulationState) {
  if (state.tick < ROAD_DISRUPTION_START_TICK) return;
  const rng = createRng(`${state.seed}:${state.tick}:road-disruption`);
  for (const r of state.roads) {
    if (r.status === 'blocked' && roadClearanceHoursRemaining(state, r) <= 0) setRoadStatus(state, r.id, 'open', state.tick);
  }
  const openRoads = state.roads.filter((r) => r.status === 'open');
  const blockedCount = state.roads.length - openRoads.length;
  if (openRoads.length === 0) return;
  const atCap = blockedCount >= Math.ceil(state.roads.length * MAX_BLOCKED_ROAD_SHARE);
  if (atCap) return;
  // Never let the table read as fully resolved for good — a real disaster keeps producing smaller
  // ongoing blockages through recovery, so once every road clears, the next one fails immediately
  // rather than waiting on the same chance roll that produces occasional *extra* ones below.
  const mustSpawn = blockedCount === 0;
  if (!mustSpawn && rng() >= 0.02) return;
  const pick = openRoads[Math.floor(rng() * openRoads.length)];
  setRoadStatus(state, pick.id, 'blocked', state.tick);
}

/** The real inter-agency request flow (follow-up fix §1): RFA/RFI/MEDEVAC/Air lift/Boats/Engineer
 * equipment, each routed to a plausible subset of NDRF/Army/IAF/Navy-Coast Guard/SDRF, progressing
 * through the full stage pipeline rather than a single fulfilled/open boolean. */
const REQUEST_STAGES = ['identified', 'recommended', 'awaiting_approval', 'requested', 'approved', 'mobilising', 'deployed', 'completed'] as const;
const REQUEST_TYPES: { type: string; agencies: string[]; slaHours: number; need: string }[] = [
  { type: 'RFA', agencies: ['NDRF', 'SDRF', 'Army'], slaHours: 8, need: 'Request for Assistance' },
  { type: 'RFI', agencies: ['NDRF', 'Army', 'IAF'], slaHours: 6, need: 'Request for Information' },
  { type: 'MEDEVAC', agencies: ['IAF', 'Army', 'Navy/Coast Guard'], slaHours: 3, need: 'Medical evacuation' },
  { type: 'Air lift', agencies: ['IAF', 'Army'], slaHours: 10, need: 'Air lift of relief supplies' },
  { type: 'Boats', agencies: ['Navy/Coast Guard', 'NDRF', 'SDRF'], slaHours: 8, need: 'Additional boats' },
  { type: 'Engineer equipment', agencies: ['Army', 'NDRF'], slaHours: 12, need: 'Engineer equipment (JCB/crane)' },
];
/** Maintained in this band once a run gets going — "roughly 10 to 20 open requests in mixed stages"
 * (follow-up fix §1): fills fast from empty, then only trickles once comfortably inside the band, so
 * natural stage-completions keep it oscillating in range rather than monotonically growing. */
const GENERIC_REQUEST_TARGET_MIN = 10;
const GENERIC_REQUEST_TARGET_MAX = 20;

function createGenericRequest(state: SimulationState, rng: Rng) {
  const tmpl = REQUEST_TYPES[Math.floor(rng() * REQUEST_TYPES.length)];
  const agency = tmpl.agencies[Math.floor(rng() * tmpl.agencies.length)];
  const slaTicks = Math.round(tmpl.slaHours * TICKS_PER_SIMULATED_HOUR);
  state.requests.push({
    id: `req-${state.requests.length}-${state.tick}`, agency, need: `${tmpl.need} (${tmpl.type})`, type: tmpl.type, stage: 'identified',
    createdAtTick: state.tick, slaHours: tmpl.slaHours, slaTicks, fulfilled: false,
  });
}

/** Real inter-agency requests with a response-time SLA, each progressing through the full
 * Identified → Completed pipeline. A request's own per-tick stage-advance chance is tuned off its
 * own SLA (urgent MEDEVACs move fast, slow-to-mobilise engineer equipment moves slower) so most
 * requests complete comfortably inside their own target, with a believable minority running over —
 * "about 80 to 90% on time" (follow-up fix §1), not a flat rate unrelated to urgency.
 * `need-`-id requests are humanitarian-deficit-driven (`advanceHumanitarianDeficitRequests`) and are
 * untouched here — they only resolve when the real stock gap they track actually closes.
 * Its own independently-seeded rng stream, not the tick's shared one — maintaining 10-20 open
 * requests means many more per-tick draws (one stage-advance roll per open request) than this used
 * to make, which would otherwise shift every other shared-rng rule's draw later in the same tick
 * purely because this feature grew (the exact bug `advanceEmergencyCalls` was already fixed for). */
function advanceRequests(state: SimulationState) {
  const rng = createRng(`${state.seed}:${state.tick}:generic-requests`);
  const openGeneric = state.requests.filter((r) => r.type && r.stage !== 'completed');
  if (openGeneric.length < GENERIC_REQUEST_TARGET_MIN) {
    if (rng() < 0.5) createGenericRequest(state, rng);
  } else if (openGeneric.length < GENERIC_REQUEST_TARGET_MAX) {
    if (rng() < 0.3) createGenericRequest(state, rng);
  }

  for (const r of state.requests) {
    if (!r.type || r.stage === 'completed') continue;
    const stageIndex = REQUEST_STAGES.indexOf(r.stage as (typeof REQUEST_STAGES)[number]);
    const advanceChance = Math.min(0.9, 8 / (0.85 * r.slaTicks));
    if (rng() >= advanceChance) continue;
    const next = REQUEST_STAGES[stageIndex + 1];
    r.stage = next;
    if (next === 'completed') {
      r.fulfilled = true;
      r.fulfilledAtTick = state.tick;
    }
  }

  // Smooth the instantaneous fulfilled-ratio into an EMA so the KPI card can't swing between 0% and
  // 100% from a single request flipping while few are open — only ever moves a small step per tick.
  const total = state.requests.length;
  const instantaneousPct = total > 0 ? (100 * state.requests.filter((r) => r.fulfilled).length) / total : state.interagencyFulfilledEma;
  state.interagencyFulfilledEma += (instantaneousPct - state.interagencyFulfilledEma) * 0.03;
}

const EMERGENCY_CALL_TYPES: SimulationState['emergencyCalls'][number]['type'][] = ['rescue', 'medical', 'food_water', 'shelter'];
const EMERGENCY_CALL_MAX_OPEN = 20;
const EMERGENCY_CALL_RETENTION_TICKS = 50;

/**
 * The simulated emergency-call/SOS feed behind the "Emergency Calls" core tile — new calls arrive
 * continuously, tied to a real village, at a rate that scales with how much real unmet need is still
 * out there (busiest during peak response, trailing off through recovery); open calls are answered
 * at a rate that slows as the backlog grows (fewer responders free per call), which is what lets the
 * tile's own Green/Amber/Red thresholds (`coreTiles.ts`) mean something instead of always reading green.
 */
function advanceEmergencyCalls(state: SimulationState) {
  // Its own independently-seeded rng stream, not the tick's shared one — this entirely separate
  // feature must never shift which random draw any other, unrelated per-tick rule happens to get
  // (the exact bug class `advanceRoutineConvoys` hit earlier: inserting a new rng-consuming call
  // into the shared stream silently changed an unrelated hazard-dynamics outcome at the same tick).
  const rng = createRng(`${state.seed}:${state.tick}:emergency-calls`);
  const openCount = state.emergencyCalls.filter((c) => !c.answered).length;
  const totalNeed = state.villages.reduce((s, v) => s + Math.max(0, v.population - v.evacuated - v.rescued), 0);
  const needScale = Math.min(1, totalNeed / Math.max(1, state.districtsTotal * 2000));
  // The tile reads "calls in the last hour" and an hour is only ~5.5 ticks, so a purely random spawn
  // left whole hours empty ("0 last hour", then "Down 100%") in the middle of a live response. A real
  // control room keeps taking calls; never let a gap run past ~45 minutes of simulated time.
  const lastCallTick = state.emergencyCalls.reduce((m, c) => Math.max(m, c.receivedAtTick), -Infinity);
  const overdueForCall = state.tick - lastCallTick >= 4;
  const spawnChance = 0.15 + 0.35 * needScale;
  if (openCount < EMERGENCY_CALL_MAX_OPEN && state.villages.length > 0 && (overdueForCall || rng() < spawnChance)) {
    const village = state.villages[Math.floor(rng() * state.villages.length)];
    state.emergencyCalls.push({
      id: `call-${state.tick}-${Math.floor(rng() * 1e6)}`,
      area: village.name, type: EMERGENCY_CALL_TYPES[Math.floor(rng() * EMERGENCY_CALL_TYPES.length)],
      pos: village.pos, receivedAtTick: state.tick, answered: false,
    });
    // Cumulative, monotonic — `state.emergencyCalls` itself is a rolling, retention-pruned window
    // (trimmed below), so this is the only real "since scenario start" count (follow-up brief §2).
    state.emergencyCallsTotal += 1;
  }
  for (const c of state.emergencyCalls) {
    if (c.answered) continue;
    const resolveChance = Math.max(0.1, 0.6 - openCount * 0.03);
    if (rng() < resolveChance) {
      c.answered = true;
      c.answeredAtTick = state.tick;
    }
  }
  if (state.emergencyCalls.length > 200) {
    state.emergencyCalls = state.emergencyCalls.filter((c) => !c.answered || state.tick - (c.answeredAtTick ?? 0) < EMERGENCY_CALL_RETENTION_TICKS);
  }
}

const DEFICIT_REQUEST_SLA_HOURS = 12;
/** "Aggregate supply-gap requests per area and sector (max ~6 open at once)" (follow-up fix §2) — one
 * request per SECTOR, summed across every location in deficit for it, never one per village. Capped
 * at the 6 most severe sectors so a scenario with many small deficits still reads as a short, real
 * list an officer could actually work through, not dozens of near-duplicate rows. */
const MAX_OPEN_SUPPLY_REQUESTS = 6;

/**
 * Every sector currently in Deficit or Critical (brief: "Every deficit automatically creates a
 * request to the responsible agency") gets one real, tracked, sector-wide request in the same
 * `state.requests` workflow `advanceRequests` already drives — created once per sector (deduped by a
 * stable `need-<sector>` id, never duplicated tick to tick), and marked fulfilled the moment that
 * sector's aggregate gap actually closes (stock arrives), not by the generic random-fulfilment roll.
 */
function advanceHumanitarianDeficitRequests(state: SimulationState) {
  const needs = deriveHumanitarianNeeds(state);
  const deficits = needs.filter((n) => n.status === 'deficit' || n.status === 'critical');

  const bySector = new Map<string, { gap: number; unit: string; agency: string; locations: number; worstStatus: string }>();
  for (const n of deficits) {
    const agg = bySector.get(n.sector) ?? { gap: 0, unit: n.unit, agency: n.responsibleAgency, locations: 0, worstStatus: n.status };
    agg.gap += n.gap;
    agg.locations += 1;
    if (n.status === 'critical') agg.worstStatus = 'critical';
    bySector.set(n.sector, agg);
  }
  // The 6 most severe sectors (critical first, then by total gap) — never every sector at once.
  const topSectors = [...bySector.entries()]
    .sort((a, b) => (a[1].worstStatus === b[1].worstStatus ? b[1].gap - a[1].gap : a[1].worstStatus === 'critical' ? -1 : 1))
    .slice(0, MAX_OPEN_SUPPLY_REQUESTS);
  const activeIds = new Set(topSectors.map(([sector]) => `need-${sector}`));

  for (const [sector, agg] of topSectors) {
    const id = `need-${sector}`;
    if (state.requests.some((r) => r.id === id)) continue;
    state.requests.push({
      id, agency: agg.agency,
      need: `${sector.replace(/_/g, ' ')} across ${agg.locations} location${agg.locations === 1 ? '' : 's'}: short ${Math.round(agg.gap).toLocaleString('en-IN')} ${agg.unit}`,
      createdAtTick: state.tick, slaHours: DEFICIT_REQUEST_SLA_HOURS,
      slaTicks: Math.round(DEFICIT_REQUEST_SLA_HOURS * TICKS_PER_SIMULATED_HOUR), fulfilled: false,
    });
  }

  // The gap has genuinely closed (no longer among the top deficit sectors) — resolve its request
  // instead of leaving it open forever once the real shortage is gone.
  for (const r of state.requests) {
    if (r.id.startsWith('need-') && !r.fulfilled && !activeIds.has(r.id)) {
      r.fulfilled = true;
      r.fulfilledAtTick = state.tick;
    }
  }
}

function advanceHospitalBeds(state: SimulationState, rng: Rng) {
  if (!state.hospitalBeds) return;
  if (rng() < 0.05) state.hospitalBeds.occupied = Math.min(state.hospitalBeds.total, state.hospitalBeds.occupied + 1);
  if (rng() < 0.03 && state.hospitalBeds.occupied > 0) state.hospitalBeds.occupied -= 1;
}

function advanceStructuresAssessed(state: SimulationState, rng: Rng) {
  if (!state.structuresAssessed) return;
  if (state.structuresAssessed.assessed < state.structuresAssessed.total && rng() < 0.2) {
    state.structuresAssessed.assessed += 1;
  }
}

/** Generic slow random-walk restoration — skipped for cyclone, which has its own deterministic
 * sharp-drop-then-exponential-recovery curve (`advanceCycloneDynamics`) since landfall is the one
 * event in this build that actually knocks out power/telecom. */
function advanceUtilities(state: SimulationState, rng: Rng) {
  if (state.hazard === 'cyclone') return;
  for (const u of state.utilities) {
    if (u.restoredShare < 100 && rng() < 0.1) u.restoredShare = Math.min(100, u.restoredShare + 1);
  }
}

/** Picks the nearest place an NDRF team still has work to do: the nearest cut-off village if any, else
 * the nearest village with people not yet evacuated/rescued, else the team holds its current position. */
function nextNeedTarget(state: SimulationState, from: LiveVillage['pos']) {
  const candidates = state.cutoffVillages.length > 0 ? state.cutoffVillages : state.villages.filter((v) => v.population - v.evacuated - v.rescued > 0);
  if (candidates.length === 0) return undefined;
  let best = candidates[0];
  let bestD = haversineKm(from, best.pos);
  for (const c of candidates.slice(1)) {
    const d = haversineKm(from, c.pos);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best.pos;
}

function nearestCampPos(state: SimulationState, from: LatLng): LatLng | undefined {
  if (state.reliefCamps.length === 0) return undefined;
  let best = state.reliefCamps[0];
  let bestD = haversineKm(from, best.pos);
  for (const c of state.reliefCamps.slice(1)) {
    const d = haversineKm(from, c.pos);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best.pos;
}

// Real speeds in km/h, converted to km/tick via this scenario's own compressed scale — the same
// 150/22/32 km/h figures `assistance.ts`'s own route-comparison ETAs use for the same asset kinds,
// so a mover's map-card ETA and its assistance-request ETA are never two disagreeing numbers for the
// same kind of asset (previously these constants were ad hoc small numbers unrelated to any real
// km/h figure, which is why a vehicle's ETA could read ~40h end to end regardless of the road's
// actual length — see etaMinutesFor/advanceVehicleMover below).
const HELI_SPEED_KMH = 150;
const BOAT_SPEED_KMH = 22;
const VEHICLE_SPEED_KMH = 32;
const HELI_SPEED_KM_PER_TICK = HELI_SPEED_KMH / TICKS_PER_SIMULATED_HOUR;
const BOAT_SPEED_KM_PER_TICK = BOAT_SPEED_KMH / TICKS_PER_SIMULATED_HOUR;
const VEHICLE_SPEED_KM_PER_TICK = VEHICLE_SPEED_KMH / TICKS_PER_SIMULATED_HOUR;
const MOVER_ARRIVAL_EPSILON_KM = 0.3;

/** The real base/landing-zone/relief-camp cycle an air or water mover flies/sails between —
 * recomputed live each time it arrives at one stop and needs the next, since the worst-need village
 * shifts tick to tick as the response progresses. */
function moverCycleStops(state: SimulationState, pos: LatLng): LatLng[] {
  const base = state.districts[0]?.center;
  const lz = nextNeedTarget(state, pos);
  const camp = nearestCampPos(state, pos);
  return [base, lz, camp].filter((p): p is LatLng => p !== undefined);
}

/** Helicopters and boats fly/sail a real base -> landing zone -> relief camp -> base loop in genuine
 * straight lines (brief: "Helicopters fly straight lines between base, landing zone and camp"). */
function advanceAirOrWaterMover(state: SimulationState, m: LiveMover, speedKmPerTick: number) {
  const arrivedOrNone = !m.destination || haversineKm(m.pos, m.destination) <= MOVER_ARRIVAL_EPSILON_KM;
  if (arrivedOrNone) {
    const stops = moverCycleStops(state, m.pos);
    if (stops.length === 0) return;
    const nextIndex = ((m.legIndex ?? -1) + 1) % stops.length;
    m.legIndex = nextIndex;
    m.destination = stops[nextIndex];
    m.legLabel = nextIndex === stops.length - 1 ? 'Returning to base' : m.kind === 'helicopter' ? 'To landing zone' : 'To relief camp';
  }
  if (m.destination) {
    m.pos = moveToward(m.pos, m.destination, speedKmPerTick);
    m.path = [m.pos, m.destination];
    m.etaMinutes = etaMinutesFor(haversineKm(m.pos, m.destination), speedKmPerTick);
  }
}

/** Minutes until arrival at the current speed, converted through this scenario's own compressed
 * tick-per-hour scale — the one formula both mover kinds use, so the ETA label is never guessed
 * client-side from a duplicated speed constant. */
function etaMinutesFor(remainingKm: number, speedKmPerTick: number): number {
  if (speedKmPerTick <= 0) return 0;
  const ticksRemaining = remainingKm / speedKmPerTick;
  return Math.round((ticksRemaining / TICKS_PER_SIMULATED_HOUR) * 60);
}

/** Trucks and ambulances follow a real road's own geometry (brief: "follow the road network and stop
 * at blocked roads") — halting only while the SPECIFIC road it's on is blocked, never for a blockage
 * elsewhere in the scenario, then picking a fresh nearby road once it reaches the end (ambient
 * ongoing traffic, not a single scripted trip). */
function advanceVehicleMover(state: SimulationState, m: LiveMover) {
  let road = m.roadId ? state.roads.find((r) => r.id === m.roadId) : undefined;
  if (!road) {
    road = [...state.roads].sort((a, b) => pointToPolylineDistanceKm(m.pos, a.path) - pointToPolylineDistanceKm(m.pos, b.path))[0];
    m.roadId = road?.id;
    m.progress = 0;
  }
  if (!road) return;
  if (road.status === 'blocked') {
    m.stalled = true;
    m.legLabel = `Halted — ${road.name} blocked`;
    return;
  }
  m.stalled = false;
  // Progress is a real distance (km/tick at `VEHICLE_SPEED_KMH`) over this specific road's own
  // length, so a long road genuinely takes longer to traverse than a short one — not the same fixed
  // number of ticks regardless of length (the previous fraction-per-tick model's bug).
  const roadLenKm = Math.max(0.1, polylineLengthKm(road.path));
  m.progress = Math.min(1, m.progress + VEHICLE_SPEED_KM_PER_TICK / roadLenKm);
  m.path = road.path;
  m.pos = interpolatePath(road.path, m.progress);
  m.destination = road.path[road.path.length - 1];
  m.legLabel = `En route via ${road.name}`;
  const remainingKm = (1 - m.progress) * roadLenKm;
  m.etaMinutes = etaMinutesFor(remainingKm, VEHICLE_SPEED_KM_PER_TICK);
  if (m.progress >= 1) m.roadId = undefined;
}

function polylineLengthKm(path: LatLng[]): number {
  let km = 0;
  for (let i = 1; i < path.length; i++) km += haversineKm(path[i - 1], path[i]);
  return km;
}

function advanceMovers(state: SimulationState) {
  for (const m of state.movers) {
    if (m.kind === 'helicopter') advanceAirOrWaterMover(state, m, HELI_SPEED_KM_PER_TICK);
    else if (m.kind === 'boat') {
      if (state.hazard === 'flood' || state.hazard === 'cyclone') advanceAirOrWaterMover(state, m, BOAT_SPEED_KM_PER_TICK);
    } else advanceVehicleMover(state, m);
  }
}

/** Moves each NDRF team toward its active task on the ground. A team only moves while `En-route`
 * (an `Assigned` team hasn't moved out yet; `On-site`/`Completed` means it has arrived and stays put).
 * Ground vehicles respect blocked roads by halting, same rule as `advanceMovers`. */
function advanceNdrfPositions(state: SimulationState) {
  const anyBlocked = state.roads.some((r) => r.status === 'blocked');
  if (anyBlocked) return;
  for (const team of state.ndrfTeams) {
    if (team.status !== 'En-route') continue;
    const target = nextNeedTarget(state, team.pos);
    if (target) team.pos = moveToward(team.pos, target, NDRF_SPEED_KM_PER_TICK);
  }
}

/** A short stand-down before a team released from a mission (`releaseResource` in `assistance.ts`) is
 * tasked again — long enough to read as a real turnaround, short enough that this scenario's small,
 * fixed team roster never sits permanently drained to all-`'Completed'`. */
const NDRF_TEAM_RETURN_COOLDOWN_TICKS = Math.round(2 * TICKS_PER_SIMULATED_HOUR);

/** Sends a team that's finished its stand-down back to base and onto standby ("Assigned") — see the
 * `completedAtTick`/`totalMissionsCompleted` doc comments on `LiveNdrfTeam` for why this exists. */
function advanceNdrfTeamReturns(state: SimulationState) {
  // A team snapping straight to `basePos` is itself ground movement — same "respects blocked roads"
  // rule `advanceNdrfPositions` already enforces for a team actually marching toward a task. Became
  // reachable (and caught by simulation.test.ts's blocked-road position invariant) once auto-dispatch
  // started re-tasking/releasing teams far more often — before, a team rarely reached this path at all
  // while a road happened to be blocked.
  const anyBlocked = state.roads.some((r) => r.status === 'blocked');
  if (anyBlocked) return;
  for (const team of state.ndrfTeams) {
    if (team.status === 'Completed' && team.completedAtTick !== undefined) {
      if (state.tick - team.completedAtTick < NDRF_TEAM_RETURN_COOLDOWN_TICKS) continue;
      team.status = 'Assigned';
      team.dutyHours = 0;
      team.pos = team.basePos;
      team.completedAtTick = undefined;
      continue;
    }
    // A team shown En-route/On-site with no real `AssistanceRequest` tasking it was never actually
    // moving toward completion in the first place — some scenario fixtures seed a team already
    // "mid-mission" for Peak-response realism, with nothing in the request pipeline ever driving it
    // forward. Left alone it would sit frozen there forever (the exact bug this closes), so stand it
    // down the moment it's recognised as untracked rather than leaving a permanent placeholder.
    if ((team.status === 'En-route' || team.status === 'On-site') && team.assignedIncidentId === undefined) {
      team.status = 'Assigned';
      team.dutyHours = 0;
      team.pos = team.basePos;
    }
  }
}

/** The only path from `missing` to `casualties` besides the scripted shock steps — a slow background
 * trickle, since in reality not every missing-person case resolves at a dramatic moment. */
function advanceCasualtyTrickle(state: SimulationState, rng: Rng) {
  for (const v of state.villages) {
    if (v.missing > 0 && rng() < 0.0035) {
      v.missing -= 1;
      v.casualties += 1;
    }
  }
}

/** Flood: a rainfall-intensity curve (gaussian bump) feeds a LAGGED river-level hydrograph (the
 * `chase` pursuit is the lag — "3-6h" compressed onto this scenario's own tick scale), which in turn
 * drives inundated area and an evacuation rate that only runs while the river is actually above the
 * danger mark. `surge` (set by the scripted `breach`/dam-release event) decays exponentially,
 * riding on top of the smooth curve rather than overriding it. */
function advanceFloodHydrology(state: SimulationState) {
  if (!state.riverLevel || state.inundatedAreaKm2 === undefined) return;
  const rain = gaussianBump(state.tick, FLOOD_RAIN_PEAK_TICK, 90);
  state.riverLevel.laggedRain = chase(state.riverLevel.laggedRain, rain, 0.01);
  state.riverLevel.surge *= 0.985;

  const target = state.riverLevel.dangerMark * (0.55 + 1.1 * state.riverLevel.laggedRain);
  state.riverLevel.current = Math.max(0.1, chase(state.riverLevel.current, target, 0.02) + state.riverLevel.surge * 0.05);

  const excess = Math.max(0, state.riverLevel.current - state.riverLevel.dangerMark);
  const urgency = Math.min(1, excess / state.riverLevel.dangerMark);
  state.inundatedAreaKm2 = Math.round(state.districtsTotal * 2.2 * urgency * 10) / 10;

  for (const v of state.villages) {
    if (urgency > 0.05) v.warned = true;
    const remaining = v.population - v.evacuated;
    if (remaining <= 0 || urgency <= 0) continue;
    const rate = 0.0012 * urgency * nearestDistrictFactor(state, v.pos);
    v.evacuated = Math.min(v.population, v.evacuated + Math.round(remaining * rate));
  }
}

/** Cyclone: a wind-speed bump (gaussian, peaking exactly at landfall) sizes the sharp utility outage
 * at landfall; a separate logistic S-curve between the warning and landfall ticks drives the
 * pre-landfall evacuation (and fishermen-accounted-for, capped below 100%) so it ramps rather than
 * jumps. Utilities then recover on an exponential restoration curve, never a random walk. */
function advanceCycloneDynamics(state: SimulationState) {
  const evacProgress = logisticProgress(state.tick, CYCLONE_WARNING_TICK, CYCLONE_LANDFALL_TICK);
  // Full evacuation compliance is never actually achieved, even with maximum warning time — some
  // share of the vulnerable population (elderly who won't leave, people unreachable in time, etc.)
  // realistically stays behind. Capping below 100% here (rather than letting the logistic curve
  // round all the way up) is what keeps Vulnerable People at Risk a real, non-zero number through
  // Peak response and Recovery, instead of an idealised "everyone vulnerable got out" result.
  const vulnerableEvacCeiling = 0.9;
  if (state.tick >= CYCLONE_WARNING_TICK) {
    for (const v of state.villages) {
      v.warned = true;
      const target = Math.round(v.vulnerable * Math.min(vulnerableEvacCeiling, evacProgress));
      if (v.evacuated < target) v.evacuated = Math.min(v.population, target);
      if (v.fishermenCount > 0) {
        const fishermenTarget = Math.round(v.fishermenCount * 0.97 * evacProgress);
        if (v.fishermenAccountedFor < fishermenTarget) v.fishermenAccountedFor = fishermenTarget;
      }
    }
  }

  if (state.tick >= CYCLONE_LANDFALL_TICK) {
    const windAtLandfall = gaussianBump(CYCLONE_LANDFALL_TICK, CYCLONE_LANDFALL_TICK, 70); // ~1 — storm surge sizes the outage depth
    const lowPoint = Math.max(3, 20 - 15 * windAtLandfall);
    const ticksSince = state.tick - CYCLONE_LANDFALL_TICK;
    for (const u of state.utilities) {
      if (ticksSince === 0) { u.restoredShare = Math.round(lowPoint); continue; }
      const recovered = 100 - (100 - lowPoint) * Math.exp(-ticksSince / 220);
      if (recovered > u.restoredShare) u.restoredShare = Math.round(recovered);
    }
  }
}

const LANDSLIDE_SLIDE_TRIGGER_TICK = 100;

/** Cyclone Stage-2 header/pre-landfall tiles: ports and the Jamnagar refinery complex secure
 * themselves once sustained wind crosses a real operational threshold (100 km/h) — continuous, so
 * any site still unsecured keeps checking every tick, not a one-off scripted flip. The registered
 * fishing fleet returns to harbour on the same real evacuation curve the villages themselves use. */
function advancePortsAndFishingFleet(state: SimulationState) {
  if (state.ports) {
    const windKmh = cycloneWindSpeedKmh(state.tick, CYCLONE_LANDFALL_TICK);
    for (const p of state.ports) {
      if (!p.secured && windKmh > 100) p.secured = true;
    }
  }
  if (state.fishingBoats && state.tick < CYCLONE_LANDFALL_TICK) {
    const progress = logisticProgress(state.tick, CYCLONE_WARNING_TICK, CYCLONE_LANDFALL_TICK);
    const targetReturned = Math.round(state.fishingBoats.totalRegistered * Math.min(0.97, progress));
    if (targetReturned > state.fishingBoats.returned) {
      state.fishingBoats.returned = targetReturned;
      state.fishingBoats.atSea = state.fishingBoats.totalRegistered - targetReturned;
    }
  }
}

/** Landslide Stage-2 header: real cumulative rainfall rising toward the alert level through the
 * warning phase, crossing it right around the scripted slide trigger (tick 100), then easing off as
 * the rain cell passes — the same shape the warning-phase tiles (soil saturation, alert severity)
 * read from, so none of them can disagree about how much rain has actually fallen. */
function advanceLandslideRainfall(state: SimulationState) {
  if (!state.rainfall) return;
  const riseProgress = Math.min(1, state.tick / LANDSLIDE_SLIDE_TRIGGER_TICK);
  const base24h = 40 + 90 * riseProgress;
  const decay = state.tick > LANDSLIDE_SLIDE_TRIGGER_TICK ? Math.exp(-(state.tick - LANDSLIDE_SLIDE_TRIGGER_TICK) / 300) : 1;
  state.rainfall.last24hMm = Math.round(40 + (base24h - 40) * decay);
  state.rainfall.last72hMm = Math.round(90 + 150 * riseProgress * Math.max(decay, 0.6));
}

/** Landslide: continuous BRO clearance once mobilised (a calibrated per-tick reopen probability,
 * standing in for a real machine clearance rate) instead of two scripted lumps; airlift sorties rise
 * while any road is still blocked, filling the gap until the roads do. */
function advanceLandslideDynamics(state: SimulationState, rng: Rng) {
  // Clearance crews aren't actually mobilised and working until this tick, but the onset 'slides'
  // event (events.ts) blocks every road much earlier (tick 100) using `blockedAtTick` for its own
  // ETA display — so `roadClearanceHoursRemaining`'s countdown (elapsed since blockedAtTick) was
  // already running for 200 ticks (~36h, nearly the whole 8-40h clearance range) before the gate
  // below ever checked it, so almost every road reopened on the very first qualifying tick, well
  // before Peak response (320) — deterministically 0 cutoff villages, every seed, every run. The
  // crew's clock only starts once they're actually mobilised: re-stamp each still-blocked road's
  // `blockedAtTick` to this tick, once, the moment the gate opens.
  if (state.tick === LANDSLIDE_CLEARANCE_START_TICK) {
    for (const r of state.roads) {
      if (r.status === 'blocked' && r.blockedAtTick !== undefined && r.blockedAtTick < LANDSLIDE_CLEARANCE_START_TICK) {
        r.blockedAtTick = LANDSLIDE_CLEARANCE_START_TICK;
      }
    }
  }
  if (state.tick >= LANDSLIDE_CLEARANCE_START_TICK) {
    for (const r of state.roads) {
      // Gated on the same clearance countdown the card/table display (roadClearanceHoursRemaining),
      // not an independent roll — previously a road could show "0h remaining" for many ticks while
      // this separate ~0.6%/tick chance hadn't yet fired, the identical ETA/status desync already
      // fixed for movers. Once the countdown reaches 0, reopening fires on the very next check.
      if (r.status === 'blocked' && roadClearanceHoursRemaining(state, r) <= 0) setRoadStatus(state, r.id, 'open', state.tick);
    }
  }
  const anyBlocked = state.roads.some((r) => r.status === 'blocked');
  if (anyBlocked) {
    for (const sortie of state.sorties) {
      if (sortie.kind === 'helicopter' && sortie.completed < sortie.planned && rng() < 0.01) sortie.completed += 1;
    }
  }
}

/** Seismic: Omori-law aftershock-rate generator (decaying as `K/(t+c)^p` since the main shock) with
 * Gutenberg-Richter-sampled magnitudes, replacing three fixed scripted aftershocks with a genuinely
 * probabilistic sequence; a rescue-efficacy multiplier decays over the "golden window" (the first
 * ~700 ticks, this scenario's compressed stand-in for 72 real hours), applied wherever a rescue wave
 * fires; hospital occupancy surges for a while after the main shock or a strong aftershock, then eases. */
/** Unlike flood/cyclone, nothing ever moved seismic's `v.evacuated` — a quake doesn't issue an
 * evacuation order, so Displaced Population stayed structurally stuck at 0 forever, inconsistent with
 * real, non-zero Total Affected Population/casualties/missing at the same tick. People whose homes are
 * damaged or destroyed do relocate to temporary shelter on their own, at a much gentler pace than a
 * flood/cyclone's organised evacuation — this rate reaches roughly a third of the population displaced
 * by Peak response (tick 300), continuing to rise gradually afterward. */
const SEISMIC_DISPLACEMENT_RATE_PER_TICK = 0.0012;

/** Seismic: a rain band (exercise scenario) arrives over the quake-shaken slopes — peaking ~60h
 * after the main shock — which is what makes the compound quake + rain landslide risk
 * (compoundRisk.ts `quakeRainSlopeRisk`) rise from Low through Watch/High to Critical. A smooth
 * deterministic bump, like the landslide rainfall above, so every reader sees the same rainfall. */
const SEISMIC_RAIN_PEAK_OFFSET_TICKS = 330;
const SEISMIC_RAIN_WIDTH_TICKS = 150;
function advanceSeismicRainfall(state: SimulationState) {
  if (!state.rainfall) return;
  const bump = gaussianBump(state.tick - state.onsetTick, SEISMIC_RAIN_PEAK_OFFSET_TICKS, SEISMIC_RAIN_WIDTH_TICKS);
  const bump24 = gaussianBump(state.tick - state.onsetTick, SEISMIC_RAIN_PEAK_OFFSET_TICKS, SEISMIC_RAIN_WIDTH_TICKS * 0.75);
  state.rainfall.last24hMm = Math.round(12 + 70 * bump24);
  state.rainfall.last72hMm = Math.round(30 + 110 * bump);
}

function advanceSeismicDynamics(state: SimulationState, rng: Rng, recordEvent: (e: Omit<SimulationEventRecord, 'tick' | 'at'>) => void) {
  advanceSeismicRainfall(state);
  for (const v of state.villages) {
    const remaining = v.population - v.evacuated - v.rescued;
    if (remaining > 0) v.evacuated = Math.min(v.population, v.evacuated + Math.round(remaining * SEISMIC_DISPLACEMENT_RATE_PER_TICK));
  }

  const rate = omoriRate(state.tick - state.onsetTick);
  if (rng() < rate) {
    const magnitude = sampleGutenbergRichter(rng);
    state.aftershocks.push({ tick: state.tick, magnitude });
    recordEvent({ kind: 'aftershock', entityType: 'Scenario', data: { magnitude } });
    if (magnitude >= 5 && state.hospitalBeds) {
      state.hospitalBeds.occupied = Math.min(state.hospitalBeds.total, state.hospitalBeds.occupied + Math.round(magnitude));
    }
    // A genuinely strong aftershock (rare) can bring down an already-weakened structure — reported as
    // a fresh incident, same as the main shock, rather than folded silently into the magnitude count.
    if (magnitude >= 5.5) {
      const worst = [...state.villages].sort((a, b) => (b.population - b.evacuated - b.rescued) - (a.population - a.evacuated - a.rescued))[0];
      if (worst) reportIncident(state, 'structure_collapse', { villageIds: [worst.id], severity: magnitude >= 6.2 ? 'critical' : 'high' }, recordEvent);
    }
  }

  // Seismic had no road-clearance mechanic at all (unlike landslide's continuous BRO clearance), so
  // Villages Cut Off/Humanitarian Needs — once set by the main shock/a collapse — never fell again,
  // not even approaching Recovery. A modest debris-clearance rate from mid-response onward gives it
  // the same "falls gradually toward Recovery" shape every other hazard already has.
  if (state.tick >= 400) {
    for (const r of state.roads) {
      // Same countdown-gated reopen as landslide's clearance above, not an independent roll.
      if (r.status === 'blocked' && roadClearanceHoursRemaining(state, r) <= 0) setRoadStatus(state, r.id, 'open', state.tick);
    }
  }
}

/** The asset-request flow's own deploy step (`approveRequest` below) has no return path of its own —
 * unlike the newer assistance-request flow (`simulation/assistance.ts`'s `releaseResource`), nothing
 * ever set a `Deployed` asset back to `Available`. Over a long enough run that drains every asset to
 * 0 available, permanently. This is the one place a `Deployed` asset recovers: after a plausible
 * mission duration since `deployedAtTick`, it returns to `Available` — the same "every deployment
 * eventually releases" invariant the assistance flow already holds, extended to this older flow too. */
// A round trip (mobilisation + on-task + return) in the 4-16h range — the same order of magnitude as
// `assistance.ts`'s own mobilisationHrs+travelHrs for a comparable asset-backed mission — rather than
// the old flat 2400-tick (432 simulated hour / 18-day) threshold, which never fired within any run a
// demo or the audit's 24h window could reach, reading as "every asset deployed forever, none recycle."
const LEGACY_ASSET_RETURN_MIN_TICKS = Math.round(4 * TICKS_PER_SIMULATED_HOUR);
const LEGACY_ASSET_RETURN_SPAN_TICKS = Math.round(12 * TICKS_PER_SIMULATED_HOUR);
function advanceLegacyAssetReturns(state: SimulationState) {
  for (const a of state.assets) {
    if (a.status !== 'Deployed' && a.status !== 'En-route') continue;
    // An asset with a live `moverId` is under active, tracked management right now — a real
    // assistance mission or a routine background mission (simulation/routineMissions.ts) — and
    // releases itself on its own completion. This blunt time-based heuristic is only for the
    // untracked "ambient Deployed" flavour assets nothing else is managing.
    if (a.moverId) continue;
    // A seed-time Deployed/En-route asset (the fixture's own starting snapshot) has no `deployedAtTick`
    // at all — treat it as deployed since tick 0, otherwise it would never be eligible to return either.
    const since = a.deployedAtTick ?? 0;
    // Stable per-asset duration (not redrawn every tick) so a given deployment's return time doesn't
    // wobble from one tick to the next — hashed from id+since rather than a per-tick rng() call.
    let h = 0;
    for (const ch of `${a.id}:${since}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const duration = LEGACY_ASSET_RETURN_MIN_TICKS + (h % LEGACY_ASSET_RETURN_SPAN_TICKS);
    if (state.tick - since >= duration) {
      a.status = 'Available';
      a.deployedAtTick = undefined;
    }
  }
}

/** Finds a few villages for a fresh wave's new affected-population bump — raises `population` (and
 * `vulnerable`/`missing` with it), never touches `evacuated`/`rescued`/`casualties`, so every existing
 * monotonic invariant (rescued/evacuated never fall, missing only this rule ever raises) still holds.
 * This is what gives the existing rescue/evacuation machinery genuinely new work once a scenario has
 * fully resolved, instead of it sitting at 0 vulnerable/0 missing forever. */
function applyFreshWaveToVillages(state: SimulationState, rng: Rng) {
  const pool = [...state.villages].sort(() => rng() - 0.5).slice(0, Math.min(3, state.villages.length));
  for (const v of pool) {
    const newPeople = Math.max(8, Math.round(v.population * 0.05));
    v.population += newPeople;
    v.vulnerable += Math.round(newPeople * 0.3);
    v.missing += Math.max(1, Math.round(newPeople * 0.08));
    v.warned = true;
  }
}

/** Gives a resolved scenario a believable reason to keep moving: once Recovery has held for a while
 * (`state.nextWaveAtTick`, scheduled in `createInitialState` and rescheduled below), a hazard-specific
 * fresh pulse fires — reusing the exact same continuous machinery each hazard already has (the flood
 * hydrograph's own surge/decay, the seismic Omori/Gutenberg-Richter aftershock shape, a BRO-cleared
 * road going back under debris) rather than a second, bespoke "wave" model per hazard. */
function advanceFreshWave(state: SimulationState, rng: Rng, recordEvent: (e: Omit<SimulationEventRecord, 'tick' | 'at'>) => void) {
  if (state.tick < state.nextWaveAtTick) return;
  applyFreshWaveToVillages(state, rng);

  if (state.hazard === 'flood' && state.riverLevel) {
    state.riverLevel.surge += 0.7;
    recordEvent({ kind: 'wave.fresh_rain_pulse', entityType: 'Scenario', data: {} });
  } else if (state.hazard === 'cyclone') {
    if (state.hospitalBeds) state.hospitalBeds.occupied = Math.min(state.hospitalBeds.total, state.hospitalBeds.occupied + rngInt(rng, 1, 3));
    recordEvent({ kind: 'wave.fresh_squall', entityType: 'Scenario', data: {} });
  } else if (state.hazard === 'landslide') {
    const openRoad = state.roads.find((r) => r.status === 'open');
    if (openRoad) setRoadStatus(state, openRoad.id, 'blocked', state.tick);
    const worst = [...state.villages].sort((a, b) => (b.population - b.evacuated - b.rescued) - (a.population - a.evacuated - a.rescued))[0];
    if (worst) reportIncident(state, 'trapped_people', { villageIds: [worst.id], severity: 'high' }, recordEvent);
    recordEvent({ kind: 'wave.fresh_landslide', entityType: 'Scenario', data: {} });
  } else if (state.hazard === 'seismic') {
    const magnitude = Math.round((5 + rng() * 1.3) * 10) / 10;
    state.aftershocks.push({ tick: state.tick, magnitude });
    if (state.hospitalBeds) state.hospitalBeds.occupied = Math.min(state.hospitalBeds.total, state.hospitalBeds.occupied + Math.round(magnitude));
    const worst = [...state.villages].sort((a, b) => (b.population - b.evacuated - b.rescued) - (a.population - a.evacuated - a.rescued))[0];
    if (worst) reportIncident(state, 'structure_collapse', { villageIds: [worst.id], severity: magnitude >= 6 ? 'critical' : 'high' }, recordEvent);
    recordEvent({ kind: 'wave.fresh_aftershock', entityType: 'Scenario', data: { magnitude } });
  }

  state.nextWaveAtTick = state.tick + WAVE_INTERVAL_TICKS + rngInt(rng, 0, WAVE_JITTER_TICKS);
}

/** Advances the simulation by exactly one tick (one simulated second). Pure: returns a new state + the events recorded this tick. */
export function advanceTick(state: SimulationState, rng: Rng = createRng(`${state.seed}:${state.tick}`)): AdvanceResult {
  const tick = state.tick + 1;
  const at = istAt(tick);
  const tickEvents: SimulationEventRecord[] = [];
  const recordEvent: (e: Omit<SimulationEventRecord, 'tick' | 'at'>) => void = (e) => {
    const full: SimulationEventRecord = { ...e, tick, at };
    tickEvents.push(full);
  };

  state.tick = tick;
  state.at = at;

  for (const scripted of getScriptedEvents(state.hazard)) {
    if (scripted.atTick === tick) scripted.apply({ state, rng, tick, recordEvent });
  }

  advanceDutyHoursAndConvoys(state, rng);
  advanceStockDrift(state, rng);
  advanceConsumableStock(state);
  advanceStockReplenishment(state, rng);
  advanceRoutineConvoys(state);
  advanceRoadDisruptions(state);
  advanceLegacyAssetReturns(state);
  advanceHospitalBeds(state, rng);
  advanceStructuresAssessed(state, rng);
  advanceUtilities(state, rng);
  advanceCasualtyTrickle(state, rng);
  if (state.hazard === 'flood') advanceFloodHydrology(state);
  if (state.hazard === 'cyclone') { advanceCycloneDynamics(state); advancePortsAndFishingFleet(state); }
  if (state.hazard === 'landslide') { advanceLandslideDynamics(state, rng); advanceLandslideRainfall(state); }
  if (state.hazard === 'seismic') advanceSeismicDynamics(state, rng, recordEvent);
  advanceFreshWave(state, rng, recordEvent);
  assignEvacueesToCamps(state);
  advanceShelterResettlement(state);
  advanceMovers(state);
  advanceNdrfPositions(state);
  advanceNdrfTeamReturns(state);
  advanceRequests(state);
  advanceEmergencyCalls(state);
  advanceHumanitarianDeficitRequests(state);
  advanceAssistanceRequests(state, rng, recordEvent);
  advanceAutoAssistance(state, recordEvent);
  advanceRoutineMissions(state, recordEvent);
  advanceTremors(state, recordEvent);
  advanceRainfallThreshold(state, recordEvent);
  advanceAmbientEvents(state, recordEvent);
  // Runs last of all state mutations that can flip a road/village cutoff status this tick (e.g. a
  // completed "clear road" mission in advanceAssistanceRequests) so the list is never one tick stale.
  recomputeCutoffVillages(state);
  recomputeIncidents(state);
  advanceAlerts(state);
  recordCoreTileHistory(state);

  state.events.push(...tickEvents);
  return { state, events: tickEvents };
}

// ---- Discrete mutation primitives (Stage 4 wires these to HTTP routes) ----

/** A commander/admin applies the rule-based advisory for a KPI — nudges the underlying state in the direction the advisory recommends. */
export function applyAdvisory(state: SimulationState, kpiKey: string, tick = state.tick): SimulationEventRecord {
  const at = istAt(tick);
  if (kpiKey === 'blocked_routes' || kpiKey === 'villages_cut_off') {
    const blocked = state.roads.find((r) => r.status === 'blocked');
    if (blocked) { blocked.status = 'open'; blocked.clearedAtTick = tick; }
  } else if (kpiKey === 'resource_shortages' || kpiKey === 'food_water_stock' || kpiKey === 'fuel_stock_days') {
    const lowest = [...state.stock].sort((a, b) => a.pct - b.pct)[0];
    if (lowest) deliverStock(state, lowest.id, 15);
  } else if (kpiKey === 'rescue_missions_pending' || kpiKey === 'people_rescued') {
    const idle = state.ndrfTeams.find((t) => t.status === 'Assigned');
    if (idle) idle.status = 'En-route';
  }
  const event: SimulationEventRecord = { tick, at, kind: 'advisory.applied', entityType: 'ScenarioKpi', entityId: kpiKey, data: { kpiKey } };
  state.events.push(event);
  return event;
}

/** A commander/admin/agency officer approves an asset request. */
export function approveRequest(state: SimulationState, requestId: string, tick = state.tick): SimulationEventRecord {
  const at = istAt(tick);
  const req = state.requests.find((r) => r.id === requestId);
  if (req && !req.fulfilled) {
    req.fulfilled = true;
    req.fulfilledAtTick = tick;
    const asset = state.assets.find((a) => a.status === 'Available' && !a.neverCycle);
    if (asset) { asset.status = 'Deployed'; asset.deployedAtTick = tick; }
  }
  const event: SimulationEventRecord = { tick, at, kind: 'request.approved', entityType: 'AssetRequest', entityId: requestId, data: {} };
  state.events.push(event);
  return event;
}

/** A team's task is marked complete — advances status, closes the matching task record, and checks SOP compliance. */
export function completeTask(state: SimulationState, teamId: string, tick = state.tick): SimulationEventRecord {
  const at = istAt(tick);
  const team = state.ndrfTeams.find((t) => t.id === teamId);
  if (team) {
    team.status = 'Completed';
    const task = state.tasks.find((t) => t.teamId === teamId && !t.completed);
    if (task) {
      task.completed = true;
      task.withinTarget = team.dutyHours <= task.targetEtaHours;
    }
  }
  const event: SimulationEventRecord = { tick, at, kind: 'task.completed', entityType: 'NdrfTeam', entityId: teamId, data: {} };
  state.events.push(event);
  return event;
}

export { recomputeCampOccupancy, consumeStock, deliverStock };
