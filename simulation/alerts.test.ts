import { describe, it, expect } from 'vitest';
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceAlerts, acknowledgeAlert, assignAlert, escalateAlert, resolveAlert, snoozeAlert } from './alerts.js';
import type { SimulationState } from './types.js';

function freshFloodState(): SimulationState {
  return createInitialState('flood', fixtures.flood, 'alerts-test');
}

describe('alert engine rules (isomorphic, pure — no DB/server needed)', () => {
  it('raises a kpi_critical alert once a threshold-tracked KPI crosses its critical limit, and dedupes the same alert on later ticks', () => {
    const state = freshFloodState();
    state.kpiThresholds.villages_cut_off = {
      warning: 1, critical: 2, polarity: 'lower_better', module: 'operations', label: 'Villages Cut Off',
    };
    for (const v of state.villages) v.cutOff = true; // villages_cut_off == state.villages.length, well above critical=2

    advanceAlerts(state);
    const firstPass = state.alerts.filter((a) => a.rule === 'kpi_critical');
    expect(firstPass.length).toBe(1);
    expect(firstPass[0].id).toMatch(/^ALR-FLD-\d{5}$/);
    const id = firstPass[0].id;

    state.tick += 1;
    advanceAlerts(state);
    const stillOpen = state.alerts.filter((a) => a.rule === 'kpi_critical' && a.status !== 'resolved');
    expect(stillOpen.length).toBe(1);
    expect(stillOpen[0].id).toBe(id);
  });

  it('does not resolve an alert on a single clear tick (hysteresis), only after enough consecutive clear ticks', () => {
    const state = freshFloodState();
    state.sensors[0].status = 'offline';
    advanceAlerts(state);
    const alert = state.alerts.find((a) => a.rule === 'sensor_offline')!;
    expect(alert).toBeTruthy();
    expect(alert.status).not.toBe('resolved');

    state.sensors[0].status = 'live';
    for (let i = 0; i < 5; i++) { state.tick += 1; advanceAlerts(state); }
    expect(state.alerts.find((a) => a.id === alert.id)!.status).not.toBe('resolved');

    for (let i = 0; i < 10; i++) { state.tick += 1; advanceAlerts(state); }
    expect(state.alerts.find((a) => a.id === alert.id)!.status).toBe('resolved');
  });

  it('acknowledge, assign, escalate and resolve each mutate the alert and append a history entry', () => {
    const state = freshFloodState();
    state.stock[0].hoursLeft = 40; // 24 <= h < 48 -> medium
    advanceAlerts(state);
    const alert = state.alerts.find((a) => a.rule === 'stock_low')!;
    expect(alert.severity).toBe('medium');

    acknowledgeAlert(state, alert.id, 'commander@demo');
    expect(state.alerts.find((a) => a.id === alert.id)!.status).toBe('acknowledged');

    assignAlert(state, alert.id, 'NDRF');
    const assigned = state.alerts.find((a) => a.id === alert.id)!;
    expect(assigned.status).toBe('assigned');
    expect(assigned.assignedAgency).toBe('NDRF');

    escalateAlert(state, alert.id);
    expect(state.alerts.find((a) => a.id === alert.id)!.severity).toBe('high');

    resolveAlert(state, alert.id, 'Resupplied by air.');
    const resolved = state.alerts.find((a) => a.id === alert.id)!;
    expect(resolved.status).toBe('resolved');
    expect(resolved.history.some((h) => h.kind === 'resolved' && h.note === 'Resupplied by air.')).toBe(true);
    expect(resolved.history.map((h) => h.kind)).toEqual(['raised', 'acknowledged', 'assigned', 'escalated', 'resolved']);
  });

  it('a snoozed alert returns early if its own severity worsens', () => {
    const state = freshFloodState();
    state.stock[0].hoursLeft = 40;
    advanceAlerts(state);
    const alert = state.alerts.find((a) => a.rule === 'stock_low')!;

    snoozeAlert(state, alert.id, 15);
    expect(state.alerts.find((a) => a.id === alert.id)!.snoozedUntilTick).toBe(state.tick + 15 * 60);

    state.tick += 5;
    state.stock[0].hoursLeft = 10; // worsens to critical
    advanceAlerts(state);
    expect(state.alerts.find((a) => a.id === alert.id)!.snoozedUntilTick).toBeUndefined();
  });

  it('a snoozed alert is unaffected by an unrelated non-critical alert, but returns once a new Critical alert appears anywhere', () => {
    const state = freshFloodState();
    state.stock[0].hoursLeft = 40;
    advanceAlerts(state);
    const alert = state.alerts.find((a) => a.rule === 'stock_low')!;
    snoozeAlert(state, alert.id, 15);

    state.tick += 1;
    state.sensors[0].status = 'offline'; // unrelated medium-severity condition
    advanceAlerts(state);
    expect(state.alerts.find((a) => a.id === alert.id)!.snoozedUntilTick).toBeDefined();

    state.tick += 1;
    state.kpiThresholds.villages_cut_off = {
      warning: 1, critical: 2, polarity: 'lower_better', module: 'operations', label: 'Villages Cut Off',
    };
    for (const v of state.villages) v.cutOff = true; // a brand-new Critical alert elsewhere
    advanceAlerts(state);
    expect(state.alerts.find((a) => a.id === alert.id)!.snoozedUntilTick).toBeUndefined();
  });
});
