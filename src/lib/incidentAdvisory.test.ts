import { describe, it, expect } from 'vitest';
import { accessibilityFor, responseStages } from './incidentAdvisory';
import type { IncidentRecord, AssistanceRequest } from '@shared';

function incident(overrides: Partial<IncidentRecord> = {}): IncidentRecord {
  return {
    id: 'INC-TST-0001', hazard: 'flood', type: 'stranded_people', typeLabel: 'Stranded people',
    location: { pos: [0, 0], placeName: 'Test village' }, severity: 'high',
    reportedAtTick: 0, reportedAt: '2026-01-01T00:00:00+05:30', reportingAgency: 'Test',
    verificationStatus: 'illustrative', status: 'open',
    counts: { affected: 0, stranded: 0, rescued: 0, evacuated: 0, requiringMedical: 0, assisted: 0 },
    villages: [], roads: [], isolatedVillageCount: 0, blockedLinkCount: 0, hospitals: [], camps: [], resources: [],
    ...overrides,
  };
}

function request(status: AssistanceRequest['status']): AssistanceRequest {
  return {
    id: 'REQ-TST-0001', incidentId: 'INC-TST-0001', hazard: 'flood', assistanceType: 'boat_rescue',
    assistanceTypeLabel: 'Boat rescue', reason: 'test', priority: 'high', requestingAgency: 'Test',
    requestedByRole: 'Agency Officer', status, routeOptions: [], slaHours: 6, slaTicks: 33,
    requestedAtTick: 0, requestedAt: '2026-01-01T00:00:00+05:30', history: [],
  };
}

describe('accessibilityFor', () => {
  it('reads Accessible when nothing is cut off or blocked', () => {
    expect(accessibilityFor(incident()).status).toBe('accessible');
  });
  it('reads Cut off when every linked village is isolated', () => {
    const inc = incident({ villages: [{ id: 'v1', name: 'A', cutOff: true, etaHrs: 2, population: 100 }], isolatedVillageCount: 1 });
    expect(accessibilityFor(inc).status).toBe('cut_off');
  });
  it('reads Partially cut off when a road is blocked but no village is fully isolated', () => {
    const inc = incident({ blockedLinkCount: 1 });
    expect(accessibilityFor(inc).status).toBe('partially_cut_off');
  });
});

describe('responseStages — strictly sequential, never shows a later stage reached before an earlier one', () => {
  it('only "Disaster Reported" is reached for a brand-new incident with no requests', () => {
    const stages = responseStages(incident(), []);
    expect(stages[0].reached).toBe(true);
    expect(stages.slice(1).every((s) => !s.reached)).toBe(true);
  });

  it('reaches through "Assistance Requested" once a request exists, no further', () => {
    const stages = responseStages(incident({ counts: { affected: 10, stranded: 5, rescued: 0, evacuated: 0, requiringMedical: 0, assisted: 0 } }), [request('requested')]);
    const byKey = Object.fromEntries(stages.map((s) => [s.key, s.reached]));
    expect(byKey.assistance_requested).toBe(true);
    expect(byKey.assistance_approved).toBe(false);
    expect(byKey.team_mobilised).toBe(false);
  });

  it('never shows "Situation Updated" reached while an earlier stage is not, even if rescues happened with no formal request (the exact case that used to render out of order)', () => {
    const inc = incident({ counts: { affected: 10, stranded: 0, rescued: 5, evacuated: 0, requiringMedical: 0, assisted: 0 } });
    const stages = responseStages(inc, []); // no assistance request raised at all
    const byKey = Object.fromEntries(stages.map((s) => [s.key, s.reached]));
    // raw data alone would mark situation_updated true (rescued>0) while assistance_requested stays
    // false — the display must cap at the first gap, so situation_updated must NOT show reached.
    expect(byKey.assistance_requested).toBe(false);
    expect(byKey.situation_updated).toBe(false);
  });

  it('reaches every stage once a request completes', () => {
    const stages = responseStages(
      incident({ status: 'closed', counts: { affected: 10, stranded: 0, rescued: 10, evacuated: 0, requiringMedical: 0, assisted: 10 } }),
      [request('completed')],
    );
    expect(stages.every((s) => s.reached)).toBe(true);
  });
});
