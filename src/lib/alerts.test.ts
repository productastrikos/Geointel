import { describe, it, expect } from 'vitest';
import { isUrgentUnacknowledged } from './alerts';
import type { AlertRecord, AlertSeverityValue, AlertStatusValue } from '@shared';

function alert(severity: AlertSeverityValue, status: AlertStatusValue): AlertRecord {
  return {
    id: 'ALR-TST-00001', dedupeKey: 'x', rule: 'test', severity, status, module: 'situational_awareness',
    hazard: 'flood', title: 't', summary: 's', kpiKeys: [], entityRefs: [], raisedAtTick: 0, raisedAt: '',
    lastSeenTick: 0, clearStreak: 0, history: [],
  };
}

describe('isUrgentUnacknowledged (bell count / banner filter)', () => {
  it('counts a new Critical or new High alert', () => {
    expect(isUrgentUnacknowledged(alert('critical', 'new'))).toBe(true);
    expect(isUrgentUnacknowledged(alert('high', 'new'))).toBe(true);
  });

  it('never counts Medium or Info, regardless of status', () => {
    expect(isUrgentUnacknowledged(alert('medium', 'new'))).toBe(false);
    expect(isUrgentUnacknowledged(alert('info', 'new'))).toBe(false);
  });

  it('never counts a Critical/High alert once it has been acknowledged, assigned or resolved', () => {
    expect(isUrgentUnacknowledged(alert('critical', 'acknowledged'))).toBe(false);
    expect(isUrgentUnacknowledged(alert('critical', 'assigned'))).toBe(false);
    expect(isUrgentUnacknowledged(alert('high', 'resolved'))).toBe(false);
  });
});
