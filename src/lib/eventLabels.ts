import type { ReplayEvent } from '../api/queries';

/** Plain-language label + a rough category per real engine event kind (brief §9's "disaster
 * reported / impact increased / roads inaccessible / assistance recommended / response action /
 * locations reached" buckets) — every kind here is a real `recordEvent({kind:...})` call somewhere in
 * `simulation/*.ts`, never an invented one. Kinds not listed are internal scheduling markers
 * (`wave.fresh_*`, `rain`) left out of the timeline as noise, not hidden evidence. */
export type EventCategory = 'reported' | 'impact' | 'access' | 'assistance' | 'response' | 'update';

interface EventMeta {
  label: string;
  category: EventCategory;
}

const EVENT_META: Record<string, EventMeta> = {
  'incident.reported': { label: 'Incident reported', category: 'reported' },
  'hazard.onset': { label: 'Disaster onset', category: 'impact' },
  main_shock: { label: 'Main shock', category: 'impact' },
  landfall: { label: 'Landfall', category: 'impact' },
  warning: { label: 'Warning issued', category: 'reported' },
  rising_river: { label: 'River rising', category: 'impact' },
  breach: { label: 'Embankment breach', category: 'impact' },
  inundation: { label: 'Area inundated — road cut off', category: 'access' },
  'village.evacuated': { label: 'Village evacuated', category: 'response' },
  'assistance.requested': { label: 'Assistance requested', category: 'assistance' },
  'assistance.updated': { label: 'Assistance status updated', category: 'assistance' },
  'routine_mission.dispatched': { label: 'Relief mission dispatched', category: 'response' },
  'routine_mission.arrived': { label: 'Relief mission reached location', category: 'response' },
  'routine_mission.completed': { label: 'Relief mission completed', category: 'update' },
  'rescue.first': { label: 'First rescue recorded', category: 'response' },
  'team.rescue': { label: 'Rescue recorded', category: 'response' },
  'casualty.confirmed': { label: 'Casualty confirmed', category: 'update' },
  clearance_underway: { label: 'Road clearance underway', category: 'access' },
  evacuation_underway: { label: 'Evacuation underway', category: 'response' },
  aftershock: { label: 'Aftershock recorded', category: 'impact' },
  'rainfall.threshold_crossed': { label: 'Rainfall limit crossed', category: 'impact' },
  recede: { label: 'Waters receding', category: 'update' },
};

export function eventLabel(e: ReplayEvent): string {
  return EVENT_META[e.kind]?.label ?? e.kind.replace(/[._]/g, ' ');
}

/** Icon/colour bucket for each ambient observation kind — so the feed isn't a wall of identical grey rows. */
const AMBIENT_CATEGORY: Record<string, EventCategory> = {
  'ambient.road_patrol': 'access', 'ambient.convoy_update': 'assistance', 'ambient.stock_check': 'assistance',
  'ambient.team_checkin': 'response', 'ambient.village_contact': 'response', 'ambient.camp_headcount': 'response',
  'ambient.hospital_update': 'response', 'ambient.fishermen_roll': 'response', 'ambient.structure_survey': 'response',
  'ambient.microtremor': 'impact', 'ambient.river_gauge': 'impact', 'ambient.rain_gauge': 'impact',
  'ambient.bulletin': 'reported', 'ambient.slope_watch': 'reported',
};

export function eventCategory(e: ReplayEvent): EventCategory {
  if (e.kind === 'tremor') return 'impact';
  return EVENT_META[e.kind]?.category ?? AMBIENT_CATEGORY[e.kind] ?? 'update';
}

/** Whether an event belongs on the incident timeline at all (excludes internal scheduling markers). */
export function isTimelineEvent(e: ReplayEvent): boolean {
  return e.kind in EVENT_META;
}

/** Routine "ambient" observations (gauge readings, patrol reports, head-counts — `simulation/ambientEvents.ts`)
 * carry their own plain-language sentence in `data.message`. They keep the live feed and each place's
 * timeline moving at all times, but are deliberately NOT `isTimelineEvent`s — one every ~10 ticks would
 * bury the key milestones on the map's incident strip. */
export function isAmbientEvent(e: ReplayEvent): boolean {
  return e.kind.startsWith('ambient.') && typeof e.data?.message === 'string';
}

/** Everything the "What is happening" feed shows: key milestones plus the ambient stream. */
export function isFeedEvent(e: ReplayEvent): boolean {
  return isTimelineEvent(e) || isAmbientEvent(e) || isTremorEvent(e);
}

/** Small earthquake tremors (`simulation/tremors.ts`) — in the live feed, kept off the incident strip. */
export function isTremorEvent(e: ReplayEvent): boolean {
  return e.kind === 'tremor';
}

/** Feed wording: the event's own sentence when it carries one (ambient observations, tremors, the
 * rainfall-limit event with its "what to do"), otherwise the milestone's fixed label. */
export function feedLabel(e: ReplayEvent): string {
  const msg = e.data?.message;
  return (isAmbientEvent(e) || isTremorEvent(e) || e.kind === 'rainfall.threshold_crossed') && typeof msg === 'string' ? msg : eventLabel(e);
}
