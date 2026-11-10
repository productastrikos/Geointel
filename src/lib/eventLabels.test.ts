import { describe, it, expect } from 'vitest';
import { eventLabel, eventCategory, isTimelineEvent } from './eventLabels';
import type { ReplayEvent } from '../api/queries';

function event(kind: string): ReplayEvent {
  return { tick: 10, at: '2026-01-01T00:00:00+05:30', kind, entityType: 'Scenario', data: {} };
}

describe('eventLabels', () => {
  it('gives a plain-language label for every real engine event kind actually used', () => {
    expect(eventLabel(event('incident.reported'))).toBe('Incident reported');
    expect(eventLabel(event('inundation'))).toBe('Area inundated — road cut off');
    expect(eventLabel(event('routine_mission.dispatched'))).toBe('Relief mission dispatched');
  });

  it('falls back to a readable version of the raw kind for anything not in the table, never crashes', () => {
    expect(eventLabel(event('some.future_kind'))).toBe('some future kind');
  });

  it('excludes internal scheduling markers (never shown on the timeline) but includes real incident events', () => {
    expect(isTimelineEvent(event('wave.fresh_rain_pulse'))).toBe(false);
    expect(isTimelineEvent(event('rain'))).toBe(false);
    expect(isTimelineEvent(event('incident.reported'))).toBe(true);
    expect(isTimelineEvent(event('assistance.requested'))).toBe(true);
  });

  it('categorises events into the brief §9 buckets', () => {
    expect(eventCategory(event('inundation'))).toBe('access');
    expect(eventCategory(event('assistance.requested'))).toBe('assistance');
    expect(eventCategory(event('rescue.first'))).toBe('response');
  });
});
