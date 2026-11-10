import { describe, it, expect } from 'vitest';
import { locateEvent } from './eventLocation';
import type { ReplayEvent } from '../api/queries';
import type { ScenarioData } from '@shared';

function scenario(overrides: Partial<ScenarioData>): ScenarioData {
  return {
    settlements: [], liveIncidents: [], ndrfTeams: [], assistanceRequests: [], infraPoints: [], movingAssets: [],
    ...overrides,
  } as ScenarioData;
}

function event(overrides: Partial<ReplayEvent>): ReplayEvent {
  return { tick: 10, at: '2026-01-01T00:00:00+05:30', kind: 'incident.reported', entityType: 'Incident', data: {}, ...overrides };
}

describe('locateEvent', () => {
  it('resolves an incident event to that incident’s real location (sets a map target)', () => {
    const data = scenario({
      liveIncidents: [{ id: 'inc1', location: { pos: [28.3, 95.15], placeName: 'Boleng village' } } as any],
    });
    const target = locateEvent(event({ entityType: 'Incident', entityId: 'inc1' }), data);
    expect(target).toEqual({ pos: [28.3, 95.15], label: 'Incident reported', detail: 'Boleng village' });
  });

  it('resolves a village event to the matching settlement', () => {
    const data = scenario({
      settlements: [{ id: 'v1', name: 'Dambuk village', pos: [28.0, 95.75], kind: 'village' } as any],
    });
    const target = locateEvent(event({ kind: 'village.evacuated', entityType: 'Village', entityId: 'v1' }), data);
    expect(target).not.toBeNull();
    expect(target?.pos).toEqual([28.0, 95.75]);
    expect(target?.detail).toBe('Dambuk village');
  });

  it('resolves an assistance-request event via its linked incident', () => {
    const data = scenario({
      assistanceRequests: [{ id: 'req1', incidentId: 'inc1' } as any],
      liveIncidents: [{ id: 'inc1', location: { pos: [27.5, 91.9], placeName: 'Jang village' } } as any],
    });
    const target = locateEvent(event({ kind: 'assistance.requested', entityType: 'AssistanceRequest', entityId: 'req1' }), data);
    expect(target?.pos).toEqual([27.5, 91.9]);
  });

  it('returns null for an event with no real entity/location to resolve (does not invent a position)', () => {
    const data = scenario({});
    const target = locateEvent(event({ kind: 'warning', entityType: 'Scenario', entityId: undefined }), data);
    expect(target).toBeNull();
  });

  it('returns null when the referenced entity id no longer exists on this scenario', () => {
    const data = scenario({ liveIncidents: [] });
    const target = locateEvent(event({ entityType: 'Incident', entityId: 'missing' }), data);
    expect(target).toBeNull();
  });
});
