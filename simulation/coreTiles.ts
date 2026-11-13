import type { SimulationState } from './types.js';
import type { HazardMode } from '@shared';

/** Same compressed scale the rest of this engine already uses for simulated hours (duty hours, road
 * clearance, mover ETAs) — duplicated locally per this codebase's convention rather than imported,
 * to avoid this file depending on rules.ts for one constant. */
const TICKS_PER_HOUR = 400 / 72;
const hoursToTicks = (hrs: number) => hrs * TICKS_PER_HOUR;
const ticksToHours = (ticks: number) => ticks / TICKS_PER_HOUR;

export type TileStatus = 'green' | 'amber' | 'red';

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

  const trendPct = prevHour.length > 0 ? Math.round(((thisHour.length - prevHour.length) / prevHour.length) * 100) : thisHour.length > 0 ? 100 : 0;
  return {
    id: 'emergency_calls', label: 'Emergency Calls', status, reason,
    value: `${thisHour.length} in last hour`, sub: `${unanswered.length} unanswered`,
    trend: { direction: thisHour.length === prevHour.length ? 'flat' : thisHour.length > prevHour.length ? 'up' : 'down', pct: Math.abs(trendPct) },
    drillDownKind: 'emergency_calls',
  };
}

function avgResponseTimeTile(state: SimulationState): CoreTile {
  const { greenHr, amberHr } = responseTimeThresholds(state.hazard);
  const windowTicks = hoursToTicks(CORE_TILE_THRESHOLDS.avgResponseTime.windowHr);
  const deployed = state.assistanceRequests.filter((r) => r.deployedAtTick !== undefined && state.tick - r.deployedAtTick < windowTicks);
  const times = deployed.map((r) => ticksToHours(r.deployedAtTick! - r.requestedAtTick));
  const avgHr = times.length > 0 ? times.reduce((s, t) => s + t, 0) / times.length : 0;
  const openWaits = state.assistanceRequests
    .filter((r) => r.deployedAtTick === undefined && r.status !== 'rejected' && r.status !== 'unavailable' && r.status !== 'completed')
    .map((r) => ticksToHours(state.tick - r.requestedAtTick));
  const longestWaitHr = openWaits.length > 0 ? Math.max(...openWaits) : 0;

  let status: TileStatus = 'green';
  if (avgHr > amberHr || longestWaitHr > amberHr) status = 'red';
  else if (avgHr > greenHr || longestWaitHr > greenHr) status = 'amber';

  // No deployments have landed inside the window yet — "0.0h avg" would read as a (false) perfect
  // response time, so this says plainly that there's no data rather than implying one.
  const hasData = times.length > 0;
  return {
    id: 'avg_response_time', label: 'Average Response Time', status,
    reason: !hasData ? 'No responses deployed in this window yet.' : status === 'green' ? 'Teams reaching sites on target.' : `Longest current wait ${longestWaitHr.toFixed(1)}h.`,
    value: hasData ? `${avgHr.toFixed(1)}h avg` : 'No data yet',
    sub: `Longest wait ${longestWaitHr.toFixed(1)}h`,
    drillDownKind: 'avg_response_time',
  };
}

function shelterOccupancyTile(state: SimulationState): CoreTile {
  const { greenPct, amberPct } = CORE_TILE_THRESHOLDS.shelterOccupancy;
  const totalCap = state.reliefCamps.reduce((s, c) => s + c.capacity, 0);
  const totalOcc = state.reliefCamps.reduce((s, c) => s + c.occupancy, 0);
  const pct = totalCap > 0 ? Math.round((100 * totalOcc) / totalCap) : 0;
  const anyFull = state.reliefCamps.some((c) => c.occupancy >= c.capacity);

  let status: TileStatus = 'green';
  if (pct > amberPct || anyFull) status = 'red';
  else if (pct >= greenPct) status = 'amber';

  return {
    id: 'shelter_occupancy', label: 'Shelter Occupancy', status,
    reason: anyFull ? 'At least one shelter is completely full.' : status === 'green' ? 'Headroom available across camps.' : 'Camps filling up.',
    value: `${pct}% occupied`, sub: `${Math.max(0, totalCap - totalOcc).toLocaleString('en-IN')} headroom`,
    drillDownKind: 'shelter_occupancy',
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
    return { id: 'relief_supplies_cover', label: 'Relief Supplies Cover', status: 'green', reason: 'No tracked consumable stock.', value: '—', drillDownKind: 'relief_supplies_cover' };
  }
  const worst = [...consumables].sort((a, b) => a.hoursLeft - b.hoursLeft)[0];
  const days = Math.round((worst.hoursLeft / 24) * 10) / 10;
  const status: TileStatus = days >= greenDays ? 'green' : days >= amberDays ? 'amber' : 'red';
  return {
    id: 'relief_supplies_cover', label: 'Relief Supplies Cover', status,
    reason: status === 'green' ? `${worst.name} has ${days} days of cover.` : `${worst.name} is the first item to run out, at ${days} days.`,
    value: `${worst.name}: ${days} days`, drillDownKind: 'relief_supplies_cover',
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

function interagencyRequestsTile(state: SimulationState): CoreTile {
  const { greenPct, amberPct, overdueHr } = CORE_TILE_THRESHOLDS.interagencyRequests;
  const generic = state.requests.filter((r) => !isSupplyGapRequest(r));
  const openSupply = state.requests.filter((r) => isSupplyGapRequest(r) && !r.fulfilled);
  const overdueSupply = openSupply.filter((r) => state.tick - r.createdAtTick > r.slaTicks);
  const supplySub = openSupply.length > 0
    ? ` · ${openSupply.length} supply request${openSupply.length === 1 ? '' : 's'} open${overdueSupply.length > 0 ? ` (${overdueSupply.length} overdue)` : ''}`
    : '';

  if (generic.length === 0) {
    return {
      id: 'interagency_requests', label: 'Inter-agency Requests',
      status: overdueSupply.length > 0 ? 'amber' : 'green',
      reason: 'No inter-agency coordination requests yet.',
      value: '—', sub: openSupply.length > 0 ? `${openSupply.length} supply request${openSupply.length === 1 ? '' : 's'} open${overdueSupply.length > 0 ? ` (${overdueSupply.length} overdue)` : ''}` : undefined,
      drillDownKind: 'interagency_requests',
    };
  }
  let onTime = 0;
  let oldestOverdueHr = 0;
  for (const r of generic) {
    const elapsedAtClose = r.fulfilled ? r.fulfilledAtTick! - r.createdAtTick : state.tick - r.createdAtTick;
    if (elapsedAtClose <= r.slaTicks) onTime++;
    if (!r.fulfilled && state.tick - r.createdAtTick > r.slaTicks) {
      oldestOverdueHr = Math.max(oldestOverdueHr, ticksToHours(state.tick - r.createdAtTick));
    }
  }
  const pct = Math.round((100 * onTime) / generic.length);
  let status: TileStatus = 'green';
  if (pct < amberPct || oldestOverdueHr > overdueHr) status = 'red';
  else if (pct < greenPct || overdueSupply.length > 0) status = 'amber';

  return {
    id: 'interagency_requests', label: 'Inter-agency Requests', status,
    reason: oldestOverdueHr > overdueHr ? `Oldest request overdue by ${oldestOverdueHr.toFixed(1)}h.` : `${pct}% answered on time.`,
    value: `${pct}% on time`, sub: (oldestOverdueHr > 0 ? `Oldest overdue ${oldestOverdueHr.toFixed(1)}h` : 'None overdue') + supplySub,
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
    reliefSuppliesCoverTile(state),
    interagencyRequestsTile(state),
  ];
}
