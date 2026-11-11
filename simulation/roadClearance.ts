import type { HazardMode } from '@shared';
import type { SimulationState, LiveRoad } from './types.js';

const TICKS_PER_SIMULATED_HOUR = 400 / 72;

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

const CAUSE_POOL: Record<HazardMode, string[]> = {
  landslide: ['Debris / slope failure', 'Mudflow across carriageway', 'Culvert washed out', 'Boulder fall on carriageway'],
  flood: ['Submerged roadway', 'Embankment breach', 'Approach road washed away', 'Bridge deck underwater'],
  seismic: ['Structural damage to bridge', 'Fissure across carriageway', 'Retaining wall collapse', 'Debris from a collapsed structure'],
  cyclone: ['Storm debris on carriageway', 'Uprooted trees blocking road', 'Downed power lines across road', 'Flooded underpass'],
};
const CREW_POOL = ['BRO Road Opening Team', 'PWD Emergency Crew', 'District Disaster Response Unit', 'Army Engineer Task Force'];

/** A road's own clearance duration, stable for its lifetime (same road always takes the same total
 * hours to clear) but varied across routes — never the one identical "12h" every blocked route used
 * to show. */
export function roadClearanceTotalHours(roadId: string): number {
  return 8 + (hashStr(roadId) % 33); // 8-40h
}

/** Hours remaining until this road is expected to reopen, counting down as real sim-ticks pass since
 * it was blocked — the bug this replaces divided elapsed ticks by 3600 (real seconds/hour) instead of
 * this scenario's actual ~5.56-ticks-per-simulated-hour scale, so the countdown never visibly moved
 * and every route read "12h" forever. */
export function roadClearanceHoursRemaining(state: SimulationState, road: LiveRoad): number {
  if (road.blockedAtTick === undefined) return roadClearanceTotalHours(road.id);
  const elapsedHours = (state.tick - road.blockedAtTick) / TICKS_PER_SIMULATED_HOUR;
  return Math.max(0, Math.round(roadClearanceTotalHours(road.id) - elapsedHours));
}

export function roadClearanceCause(hazard: HazardMode, roadId: string): string {
  const pool = CAUSE_POOL[hazard];
  return pool[hashStr(roadId) % pool.length];
}

export function roadClearanceCrew(roadId: string): string {
  return CREW_POOL[hashStr(`${roadId}:crew`) % CREW_POOL.length];
}

/** A different currently-open road to divert via — never the hardcoded "—" placeholder every blocked
 * route used to show regardless of what else was actually open. */
export function roadAlternateName(state: SimulationState, road: LiveRoad): string {
  const alternates = state.roads.filter((r) => r.id !== road.id && r.status === 'open');
  if (alternates.length === 0) return 'None available — single access route';
  return alternates[hashStr(road.id) % alternates.length].name;
}
