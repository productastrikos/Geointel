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
  recede: { label: 'Waters receding', category: 'update' },
};

export function eventLabel(e: ReplayEvent): string {
  return EVENT_META[e.kind]?.label ?? e.kind.replace(/[._]/g, ' ');
}

export function eventCategory(e: ReplayEvent): EventCategory {
  return EVENT_META[e.kind]?.category ?? 'update';
}

/** Whether an event belongs on the incident timeline at all (excludes internal scheduling markers). */
export function isTimelineEvent(e: ReplayEvent): boolean {
  return e.kind in EVENT_META;
}
