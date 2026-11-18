import type { SimulationState } from './types.js';
import type { HazardMode } from '@shared';
import { rescueAssetKind, RESCUE_KINDS, rescueKindCount } from './hazardTiles.js';

/** Same compressed scale the rest of this engine already uses for simulated hours (duty hours, road
 * clearance, mover ETAs) — duplicated locally per this codebase's convention rather than imported,
 * to avoid this file depending on rules.ts for one constant. */
const TICKS_PER_HOUR = 400 / 72;
const hoursToTicks = (hrs: number) => hrs * TICKS_PER_HOUR;
const ticksToHours = (ticks: number) => ticks / TICKS_PER_HOUR;

/** 'neutral' is for "no data yet" states only (follow-up fix §2) — never a real reading, so it must
 * never render as Green (which would misleadingly imply "on target"). */
export type TileStatus = 'green' | 'amber' | 'red' | 'neutral';

export interface CoreTile {
  id: string;
  label: string;
  status: TileStatus;
  reason: string;
  value: string;
  sub?: string;
  trend?: { direction: 'up' | 'down' | 'flat'; pct: number };
  drillDownKind: string;
}

/**
 * Every Green/Amber/Red threshold and target behind the Core 5 tiles, in one place (brief: "live in
 * one config, not scattered in components") — nothing in `coreTiles.ts` hard-codes a number inline,
 * everything reads from here.
 */
export const CORE_TILE_THRESHOLDS = {
  emergencyCalls: { answerTargetMin: 15, redOldestMin: 30 },
  avgResponseTime: { greenHr: 2, amberHr: 4, windowHr: 6 },
  /** Landslide's own looser response-time bar — difficult terrain and blocked roads make the
   * default 2h/4h unrealistic. */
  avgResponseTimeOverride: { landslide: { greenHr: 3, amberHr: 6 } } as Partial<Record<HazardMode, { greenHr: number; amberHr: number }>>,
  shelterOccupancy: { greenPct: 80, amberPct: 95 },
  reliefSuppliesCover: { greenDays: 3, amberDays: 1 },
  interagencyRequests: { greenPct: 90, amberPct: 75, overdueHr: 6 },
};

function responseTimeThresholds(hazard: HazardMode) {
  return CORE_TILE_THRESHOLDS.avgResponseTimeOverride[hazard] ?? CORE_TILE_THRESHOLDS.avgResponseTime;
}

/** No history entry exists yet / nothing to compare — `trendFor` must never fabricate an Up/Down/
 * Steady out of this, so it's a distinct sentinel from any real value these metrics can take. */
const NO_TREND_DATA = -1;

/** One real, comparable number per Core tile, sampled every tick into `state.coreTileHistory` (in
 * `rules.ts`) so a trend badge can compare "now" against "1 hour of sim time ago" (follow-up fix
 * §4) — Core tiles are otherwise computed fresh from live state with no memory of their own. */
export function coreTileMetricSnapshot(state: SimulationState): Record<string, number> {
  const totalCap = state.reliefCamps.reduce((s, c) => s + c.capacity, 0);
  const totalOcc = state.reliefCamps.reduce((s, c) => s + c.occupancy, 0);

  const consumables = state.stock.filter((s) => CONSUMABLE_STOCK_PATTERN.test(s.name));
  const worstDays = consumables.length > 0 ? Math.min(...consumables.map((s) => s.hoursLeft / 24)) : NO_TREND_DATA;

  const allDeployed = state.assistanceRequests.filter((r) => r.deployedAtTick !== undefined);
  const medianHr = allDeployed.length > 0
    ? median(allDeployed.map((r) => ticksToHours(r.deployedAtTick! - r.requestedAtTick)))
    : NO_TREND_DATA;

  const generic = state.requests.filter((r) => !isSupplyGapRequest(r));
  const onTimePct = generic.length > 0
    ? Math.round((100 * generic.filter((r) => {
      const elapsed = r.fulfilled ? r.fulfilledAtTick! - r.createdAtTick : state.tick - r.createdAtTick;
      return elapsed <= r.slaTicks;
    }).length) / generic.length)
    : NO_TREND_DATA;

  const hourTicks = hoursToTicks(1);
  const callsLastHour = state.emergencyCalls.filter((c) => state.tick - c.receivedAtTick < hourTicks).length;

  const rescueAssets = state.assets.filter((a) => rescueAssetKind(a.category, a.name) !== undefined);
  const readyPct = rescueAssets.length > 0 ? Math.round((100 * rescueAssets.filter((a) => a.status === 'Available').length) / rescueAssets.length) : NO_TREND_DATA;

  return {
    emergency_calls: callsLastHour,
    avg_response_time: medianHr,
    shelter_occupancy: totalCap > 0 ? Math.round((100 * totalOcc) / totalCap) : NO_TREND_DATA,
    relief_supplies_cover: worstDays,
    interagency_requests: onTimePct,
    response_capacity: readyPct,
  };
}

/** Compares `current` against the history entry closest to 1 sim-hour ago. Returns `undefined`
 * (never a fabricated trend) before the run has reached 1 hour old, before any history exists, or
 * when either side is the "no data" sentinel. */
function trendFor(state: SimulationState, key: string, current: number): CoreTile['trend'] | undefined {
  if (current === NO_TREND_DATA || state.tick < hoursToTicks(1) || state.coreTileHistory.length === 0) return undefined;
  const targetTick = state.tick - hoursToTicks(1);
  let closest = state.coreTileHistory[0];
  for (const h of state.coreTileHistory) {
    if (Math.abs(h.tick - targetTick) < Math.abs(closest.tick - targetTick)) closest = h;
  }
  const prev = closest.values[key];
  if (prev === undefined || prev === NO_TREND_DATA) return undefined;
  const delta = current - prev;
  const pct = prev !== 0 ? Math.round((Math.abs(delta) / Math.abs(prev)) * 100) : delta !== 0 ? 100 : 0;
  if (pct < 1) return { direction: 'flat', pct: 0 };
  return { direction: delta > 0 ? 'up' : 'down', pct };
}

/** Sampled once per tick (see `advanceTick` in rules.ts) — a fixed-length ring buffer (never grows
 * unbounded over a long run) comfortably covering more than an hour even at the fastest 60x
 * playback speed, since `advanceTick` still runs once per simulated tick regardless of speed. */
const CORE_TILE_HISTORY_MAX_ENTRIES = 20;

export function recordCoreTileHistory(state: SimulationState): void {
  state.coreTileHistory.push({ tick: state.tick, values: coreTileMetricSnapshot(state) });
  if (state.coreTileHistory.length > CORE_TILE_HISTORY_MAX_ENTRIES) state.coreTileHistory.shift();
}

function emergencyCallsTile(state: SimulationState): CoreTile {
  const { answerTargetMin, redOldestMin } = CORE_TILE_THRESHOLDS.emergencyCalls;
  const hourTicks = hoursToTicks(1);
  const thisHour = state.emergencyCalls.filter((c) => state.tick - c.receivedAtTick < hourTicks);
  const prevHour = state.emergencyCalls.filter((c) => state.tick - c.receivedAtTick >= hourTicks && state.tick - c.receivedAtTick < hourTicks * 2);
  const unanswered = state.emergencyCalls.filter((c) => !c.answered);
  const oldestUnansweredMin = unanswered.length > 0 ? Math.max(...unanswered.map((c) => ticksToHours(state.tick - c.receivedAtTick) * 60)) : 0;
  const anyAnsweredLate = state.emergencyCalls.some((c) => c.answered && ticksToHours(c.answeredAtTick! - c.receivedAtTick) * 60 > answerTargetMin);

  let status: TileStatus = 'green';
  let reason = 'All calls answered within target.';
  if (oldestUnansweredMin > redOldestMin) {
    status = 'red';
    reason = `Oldest unanswered call waiting ${Math.round(oldestUnansweredMin)} min.`;
  } else if (unanswered.length > 0 || thisHour.length > prevHour.length) {
    status = 'amber';
    reason = unanswered.length > 0 ? `${unanswered.length} call${unanswered.length === 1 ? '' : 's'} unanswered.` : 'Call volume rising vs the previous hour.';
  } else if (anyAnsweredLate) {
    status = 'amber';
    reason = 'Some calls answered past the 15-minute target.';
  }

  return {
    id: 'emergency_calls', label: 'Emergency Calls Received', status, reason,
    value: `${thisHour.length} last hour · ${state.emergencyCallsTotal.toLocaleString('en-IN')} total`, sub: `${unanswered.length} unanswered`,
    trend: trendFor(state, 'emergency_calls', thisHour.length),
    drillDownKind: 'emergency_calls',
  };
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function avgResponseTimeTile(state: SimulationState): CoreTile {
  const { greenHr, amberHr } = responseTimeThresholds(state.hazard);
  const windowTicks = hoursToTicks(CORE_TILE_THRESHOLDS.avgResponseTime.windowHr);
  const allDeployed = state.assistanceRequests.filter((r) => r.deployedAtTick !== undefined);
  // Prefer deployments inside the last 6h; once that window is empty but real deployments have
  // happened earlier in the run, fall back to the most recent ones on record instead of claiming
  // there's no data at all (follow-up fix §2) — "No data yet" is reserved for before the FIRST
  // response, never for "nothing happened to be in this exact window".
  const recentDeployed = allDeployed.filter((r) => state.tick - r.deployedAtTick! < windowTicks);
  const sample = recentDeployed.length > 0 ? recentDeployed : allDeployed;
  const medianHr = median(sample.map((r) => ticksToHours(r.deployedAtTick! - r.requestedAtTick)));

  const openWaits = state.assistanceRequests
    .filter((r) => r.deployedAtTick === undefined && r.status !== 'rejected' && r.status !== 'unavailable' && r.status !== 'completed')
    .map((r) => ticksToHours(state.tick - r.requestedAtTick));
  const longestWaitHr = openWaits.length > 0 ? Math.max(...openWaits) : 0;

  if (allDeployed.length === 0) {
    // Genuinely never deployed anything yet — 'neutral', never Green, since Green would read as
    // "on target" when there's nothing to judge.
    return {
      id: 'avg_response_time', label: 'Average Response Time', status: 'neutral',
      reason: 'No responses deployed yet.', value: 'No data yet',
      sub: longestWaitHr > 0 ? `Longest wait ${longestWaitHr.toFixed(1)}h` : undefined,
      drillDownKind: 'avg_response_time',
    };
  }

  let status: TileStatus = 'green';
  if (medianHr > amberHr || longestWaitHr > amberHr) status = 'red';
  else if (medianHr > greenHr || longestWaitHr > greenHr) status = 'amber';

  const windowLabel = recentDeployed.length > 0 ? 'last 6h' : 'most recent on record';
  // Fix Round F item 4 — "1.4h median" (a HISTORICAL figure from past deployments) sitting next to
  // "Longest wait 0.0h" reads as contradictory, even though both were already correctly and
  // identically computed (this tile's own `longestWaitHr` and the drilldown's `longestOpenHr` already
  // matched exactly — not a data bug). The real gap was that nothing told the reader these are two
  // DIFFERENT populations: historical deploys vs. requests open RIGHT NOW. Naming the open count
  // explicitly makes "0.0h" read as "nothing is currently waiting" instead of looking impossible.
  const waitSub = openWaits.length > 0
    ? `Longest current wait ${longestWaitHr.toFixed(1)}h (${openWaits.length} request${openWaits.length === 1 ? '' : 's'} open now)`
    : 'No requests currently waiting';
  return {
    id: 'avg_response_time', label: 'Average Response Time', status,
    reason: status === 'green' ? 'Teams reaching sites on target.' : `Longest current wait ${longestWaitHr.toFixed(1)}h.`,
    value: `${medianHr.toFixed(1)}h median`,
    sub: `deploy time, ${windowLabel} · ${waitSub.toLowerCase()}`,
    trend: trendFor(state, 'avg_response_time', medianHr),
    drillDownKind: 'avg_response_time',
  };
}

function shelterOccupancyTile(state: SimulationState): CoreTile {
  const { greenPct, amberPct } = CORE_TILE_THRESHOLDS.shelterOccupancy;
  const { greenDays, amberDays } = CORE_TILE_THRESHOLDS.reliefSuppliesCover;
  const totalCap = state.reliefCamps.reduce((s, c) => s + c.capacity, 0);
  const totalOcc = state.reliefCamps.reduce((s, c) => s + c.occupancy, 0);
  const pct = totalCap > 0 ? Math.round((100 * totalOcc) / totalCap) : 0;
  const anyFull = state.reliefCamps.some((c) => c.occupancy >= c.capacity);
  // Fix Round F item 4 — beds-only occupancy could read GREEN while the same camps' real supply
  // cover (same pool `reliefSuppliesCoverTile` reads) was down to 0.0-0.4 days, since nothing here
  // ever looked at supply. A camp with headroom but no food/water left is not actually "fine" —
  // reuse the same consumable-stock days-of-cover thresholds this tile's sibling already uses, and
  // let it pull status down (never up: full supply never excuses genuinely full beds).
  const consumables = state.stock.filter((s) => CONSUMABLE_STOCK_PATTERN.test(s.name));
  const worstSupplyDays = consumables.length > 0 ? Math.min(...consumables.map((s) => s.hoursLeft / 24)) : undefined;
  const supplyStatus: TileStatus = worstSupplyDays === undefined ? 'green'
    : worstSupplyDays < amberDays ? 'red' : worstSupplyDays < greenDays ? 'amber' : 'green';

  let status: TileStatus = 'green';
  if (pct > amberPct || anyFull || supplyStatus === 'red') status = 'red';
  else if (pct >= greenPct || supplyStatus === 'amber') status = 'amber';

  const reason = anyFull ? 'At least one shelter is completely full.'
    : supplyStatus === 'red' ? `Beds have headroom, but supply cover is down to ${worstSupplyDays!.toFixed(1)} days.`
    : supplyStatus === 'amber' ? `Supply cover is getting tight (${worstSupplyDays!.toFixed(1)} days).`
    : status === 'green' ? 'Headroom available across camps.' : 'Camps filling up.';

  return {
    id: 'shelter_occupancy', label: 'Shelter Occupancy', status, reason,
    value: `${pct}% occupied`,
    sub: worstSupplyDays !== undefined
      ? `${Math.max(0, totalCap - totalOcc).toLocaleString('en-IN')} headroom · supply cover ${worstSupplyDays.toFixed(1)}d`
      : `${Math.max(0, totalCap - totalOcc).toLocaleString('en-IN')} headroom`,
    trend: trendFor(state, 'shelter_occupancy', totalCap > 0 ? pct : NO_TREND_DATA),
    drillDownKind: 'shelter_occupancy',
  };
}

/** Response Capacity / Asset Readiness — uniform across every hazard (follow-up brief §2), promoted
 * from flood's own former hazard-specific "Rescue Assets Ready" tile. Counts the same real
 * boats/helicopters/vehicles subset `rescueAssetKind` already classifies for the drill-down, so the
 * Core tile and its drill-down never disagree about what's being counted. */
function responseCapacityTile(state: SimulationState): CoreTile {
  const rescueAssets = state.assets.filter((a) => rescueAssetKind(a.category, a.name) !== undefined);
  // Only the kinds this hazard actually has — "0 boats · 0 helicopters · 0 vehicles" on an earthquake
  // page is noise; its capacity is equipment sets, ambulances and search teams.
  const breakdown = RESCUE_KINDS
    .map((k) => ({ k, n: rescueAssets.filter((a) => rescueAssetKind(a.category, a.name) === k).length }))
    .filter((x) => x.n > 0)
    .map((x) => rescueKindCount(x.k, x.n))
    .join(' · ');
  const readyCount = rescueAssets.filter((a) => a.status === 'Available').length;
  const totalCount = rescueAssets.length;
  const readyPct = totalCount > 0 ? Math.round((100 * readyCount) / totalCount) : 100;
  // Fix Round F item 4 — two real bugs here: (1) `totalCount === 0` (no rescue-capable assets at all
  // for this hazard) read GREEN, the same misleadingly-optimistic "nothing to judge" mistake Average
  // Response Time already guards against with 'neutral' — fixed the same way. (2) a percentage-only
  // threshold called "1 ready / 2 total" GREEN (50% clears the 40% bar) even though the ABSOLUTE
  // margin is razor-thin — one asset going unavailable would leave zero spare capacity. GREEN now
  // also requires at least 2 assets genuinely ready, not just a passing percentage of a tiny total.
  const status: TileStatus = totalCount === 0 ? 'neutral'
    : readyCount === 0 ? 'red'
    : readyPct >= 40 && readyCount >= 2 ? 'green'
    : 'amber';

  return {
    id: 'response_capacity', label: 'Response Capacity (Asset Readiness)', status,
    reason: totalCount === 0 ? 'No rescue assets are tracked for this hazard.' : `${readyCount} of ${totalCount} rescue assets ready now.`,
    value: totalCount === 0 ? 'None tracked' : `${readyCount} ready / ${totalCount} total`,
    sub: breakdown,
    trend: trendFor(state, 'response_capacity', totalCount > 0 ? readyPct : NO_TREND_DATA),
    drillDownKind: 'rescue_assets_ready',
  };
}

/** Only consumables are measured in "days of cover" — water, food and medical supplies are drawn
 * down and resupplied continuously, so a days-left figure means something for them. Tarpaulins/NFI
 * and other shelter items are one-off issued items, not consumed on a clock, so they're counted (not
 * timed) in the drill-down instead (brief Stage 3 follow-up §10). */
const CONSUMABLE_STOCK_PATTERN = /food|water|medic/i;

function reliefSuppliesCoverTile(state: SimulationState): CoreTile {
  const { greenDays, amberDays } = CORE_TILE_THRESHOLDS.reliefSuppliesCover;
  const consumables = state.stock.filter((s) => CONSUMABLE_STOCK_PATTERN.test(s.name));
  if (consumables.length === 0) {
    return { id: 'relief_supplies_cover', label: 'Relief Supplies Sufficiency', status: 'green', reason: 'No tracked consumable stock.', value: '—', drillDownKind: 'relief_supplies_cover' };
  }
  const worst = [...consumables].sort((a, b) => a.hoursLeft - b.hoursLeft)[0];
  const days = Math.round((worst.hoursLeft / 24) * 10) / 10;
  const status: TileStatus = days >= greenDays ? 'green' : days >= amberDays ? 'amber' : 'red';
  return {
    id: 'relief_supplies_cover', label: 'Relief Supplies Sufficiency', status,
    reason: status === 'green' ? `${worst.name} has ${days} days of cover.` : `${worst.name} is the first item to run out, at ${days} days.`,
    value: `${worst.name}: ${days} days`,
    trend: trendFor(state, 'relief_supplies_cover', days),
    drillDownKind: 'relief_supplies_cover',
  };
}

/** `need-*` requests are auto-generated supply-gap flags (one per sector/location in deficit — see
 * `advanceHumanitarianDeficitRequests`), not agency-to-agency coordination asks — they only close
 * when the real stock gap closes, which can genuinely take far longer than a normal request's SLA.
 * Folding them into the generic % on-time / oldest-overdue figures let one ongoing shortage pin the
 * tile Red for the entire run (follow-up fix §C12/§3). They're counted separately instead, as an
 * open-count the Relief Supplies Cover tile's own shortage already explains. */
function isSupplyGapRequest(r: SimulationState['requests'][number]): boolean {
  return r.id.startsWith('need-');
}

/** Informational supply-request text for the tile's `sub` line — never contradicts the generic
 * overdue statement ("None overdue" next to "(N overdue)" was the follow-up fix §1 bug), since it
 * always names what it's counting (supply requests) rather than reusing the bare word "overdue". */
function supplySubText(openSupply: SimulationState['requests'], overdueSupply: SimulationState['requests']): string {
  if (openSupply.length === 0) return '';
  const label = `${openSupply.length} supply request${openSupply.length === 1 ? '' : 's'} open`;
  return overdueSupply.length === 0 ? ` · ${label}` : ` · ${label}, ${overdueSupply.length} past target`;
}

function interagencyRequestsTile(state: SimulationState): CoreTile {
  const { greenPct, amberPct, overdueHr } = CORE_TILE_THRESHOLDS.interagencyRequests;
  const generic = state.requests.filter((r) => !isSupplyGapRequest(r));
  const openSupply = state.requests.filter((r) => isSupplyGapRequest(r) && !r.fulfilled);
  const overdueSupply = openSupply.filter((r) => state.tick - r.createdAtTick > r.slaTicks);
  // Supply-gap requests are a different kind of thing (an ongoing stock shortage, not an
  // inter-agency coordination ask) and never change THIS tile's colour, only its informational sub
  // line (follow-up fix §1) — colour follows the generic %/overdue thresholds alone.

  if (generic.length === 0) {
    return {
      id: 'interagency_requests', label: 'Inter-agency Requests', status: 'green',
      reason: 'No inter-agency coordination requests yet.',
      value: '—', sub: openSupply.length > 0 ? supplySubText(openSupply, overdueSupply).replace(/^ · /, '') : undefined,
      drillDownKind: 'interagency_requests',
    };
  }
  let onTime = 0;
  let oldestOverdueHr = 0;
  for (const r of generic) {
    const elapsedAtClose = r.fulfilled ? r.fulfilledAtTick! - r.createdAtTick : state.tick - r.createdAtTick;
    if (elapsedAtClose <= r.slaTicks) onTime++;
    if (!r.fulfilled && state.tick - r.createdAtTick > r.slaTicks) {
      // How far PAST its own response target — not its total age, which read "overdue by 9.4h" for a
      // request that was only ~1.5h late.
      oldestOverdueHr = Math.max(oldestOverdueHr, ticksToHours(state.tick - r.createdAtTick - r.slaTicks));
    }
  }
  const pct = Math.round((100 * onTime) / generic.length);
  let status: TileStatus = 'green';
  if (pct < amberPct || oldestOverdueHr > overdueHr) status = 'red';
  else if (pct < greenPct) status = 'amber';

  return {
    id: 'interagency_requests', label: 'Inter-agency Requests', status,
    reason: oldestOverdueHr > overdueHr
      ? `Oldest request overdue by ${oldestOverdueHr.toFixed(1)}h.`
      : status === 'amber'
        ? `${pct}% answered on time — below the ${greenPct}% target.`
        : `${pct}% answered on time.`,
    value: `${pct}% on time`,
    sub: (oldestOverdueHr > 0 ? `Oldest overdue ${oldestOverdueHr.toFixed(1)}h` : 'No inter-agency requests overdue') + supplySubText(openSupply, overdueSupply),
    trend: trendFor(state, 'interagency_requests', pct),
    drillDownKind: 'interagency_requests',
  };
}

/**
 * The 5 core tiles, identical in label/order/position across every hazard (brief Stage 1 rule 1) —
 * only the live numbers behind them differ. Hazard header and hazard-specific tiles are a separate
 * function (Stage 2), kept out of this one so this list never silently grows per-hazard.
 */
export function deriveCoreTiles(state: SimulationState): CoreTile[] {
  return [
    emergencyCallsTile(state),
    avgResponseTimeTile(state),
    shelterOccupancyTile(state),
    responseCapacityTile(state),
    reliefSuppliesCoverTile(state),
    interagencyRequestsTile(state),
  ];
}
