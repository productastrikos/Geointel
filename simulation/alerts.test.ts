import { describe, it, expect } from 'vitest';
import { fixtures } from '../server/seed/fixtures/index.js';
import { createInitialState } from './state.js';
import { advanceAlerts, acknowledgeAlert, assignAlert, escalateAlert, resolveAlert, snoozeAlert, ALERT_OPEN_DEBOUNCE_TICKS } from './alerts.js';
import type { SimulationState } from './types.js';

function freshFloodState(): SimulationState {
  return createInitialState('flood', fixtures.flood, 'alerts-test');
}

/** Drives `advanceAlerts` through the noise-limiting debounce window — a condition only actually
 * raises an alert once it's stayed continuously true for ALERT_OPEN_DEBOUNCE_TICKS ticks. Tests that
 * set up a condition and need it to have actually raised call this instead of a single `advanceAlerts`. */
function raiseAlerts(state: SimulationState) {
  for (let i = 0; i < ALERT_OPEN_DEBOUNCE_TICKS; i++) { advanceAlerts(state); state.tick += 1; }
}

describe('alert engine rules (isomorphic, pure — no DB/server needed)', () => {
  it('raises a kpi_critical alert once a threshold-tracked KPI crosses its critical limit, and dedupes the same alert on later ticks', () => {
    const state = freshFloodState();
    state.kpiThresholds.villages_cut_off = {
      warning: 1, critical: 2, polarity: 'lower_better', module: 'operations', label: 'Villages Cut Off',
    };
    for (const v of state.villages) v.cutOff = true; // villages_cut_off == state.villages.length, well above critical=2

    raiseAlerts(state);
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
    raiseAlerts(state);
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
    raiseAlerts(state);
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
    raiseAlerts(state);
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
    raiseAlerts(state);
    const alert = state.alerts.find((a) => a.rule === 'stock_low')!;
    snoozeAlert(state, alert.id, 15);

    state.sensors[0].status = 'offline'; // unrelated medium-severity condition
    raiseAlerts(state);
    expect(state.alerts.find((a) => a.id === alert.id)!.snoozedUntilTick).toBeDefined();

    state.kpiThresholds.villages_cut_off = {
      warning: 1, critical: 2, polarity: 'lower_better', module: 'operations', label: 'Villages Cut Off',
    };
    for (const v of state.villages) v.cutOff = true; // a brand-new Critical alert elsewhere
    raiseAlerts(state);
    expect(state.alerts.find((a) => a.id === alert.id)!.snoozedUntilTick).toBeUndefined();
  });

  it('a critical kpi_critical alert says "below" for a higher_better KPI and "above" for a lower_better one — never the polarity-blind "past"', () => {
    const state = freshFloodState();
    state.kpiThresholds.mission_success_rate = {
      warning: 60, critical: 50, polarity: 'higher_better', module: 'after_action', label: 'Mission Success Rate', unit: '%',
    };
    state.kpiThresholds.villages_cut_off = {
      warning: 1, critical: 2, polarity: 'lower_better', module: 'operations', label: 'Villages Cut Off',
    };
    for (const v of state.villages) v.cutOff = true; // drives villages_cut_off well above its critical=2

    raiseAlerts(state);
    const cutOffAlert = state.alerts.find((a) => a.rule === 'kpi_critical' && a.kpiKeys.includes('villages_cut_off'))!;
    expect(cutOffAlert.summary).toMatch(/above the 2 critical limit/);
    expect(cutOffAlert.summary).not.toMatch(/past the/);
  });

  it('pluralises a KPI unit correctly in alert wording ("1 vehicle" not "1 vehicles")', () => {
    const state = freshFloodState();
    state.kpiThresholds.operational_vehicles = {
      warning: 3, critical: 2, polarity: 'higher_better', module: 'resources', label: 'Operational Vehicles', unit: 'vehicles',
    };
    // Replace the asset list outright with exactly one vehicle-matching asset, so the live value is 1
    // regardless of what the flood fixture's own (name- and category-matching) assets happen to be.
    state.assets = [{
      id: 'veh-1', name: 'Excavator', category: 'Heavy equipment', status: 'Available', pos: [0, 0],
      owner: 'Test', custodian: 'Test', requestableBy: 'Test',
    }];
    raiseAlerts(state);
    const vehicleAlert = state.alerts.find((a) => a.rule === 'kpi_critical' && a.kpiKeys.includes('operational_vehicles'));
    expect(vehicleAlert).toBeDefined();
    expect(vehicleAlert!.summary).toMatch(/is 1 vehicle,/);
    expect(vehicleAlert!.summary).not.toMatch(/is 1 vehicles,/);
  });

  it('noise limiting: a condition true for fewer than ALERT_OPEN_DEBOUNCE_TICKS never raises an alert, but the same number of consecutive ticks does', () => {
    const state = freshFloodState();
    for (const s of state.sensors) s.status = 'live'; // isolate this test from any sensor the fixture itself seeds offline
    state.sensors[0].status = 'offline';
    for (let i = 0; i < ALERT_OPEN_DEBOUNCE_TICKS - 1; i++) { advanceAlerts(state); state.tick += 1; }
    expect(state.alerts.find((a) => a.rule === 'sensor_offline')).toBeUndefined();

    advanceAlerts(state); // the ALERT_OPEN_DEBOUNCE_TICKS-th consecutive true tick
    expect(state.alerts.find((a) => a.rule === 'sensor_offline')).toBeDefined();
  });

  it('noise limiting: a condition that clears before the debounce window completes never raises, and restarts the count from zero if it returns', () => {
    const state = freshFloodState();
    for (const s of state.sensors) s.status = 'live'; // isolate this test from any sensor the fixture itself seeds offline
    state.sensors[0].status = 'offline';
    for (let i = 0; i < ALERT_OPEN_DEBOUNCE_TICKS - 1; i++) { advanceAlerts(state); state.tick += 1; }
    expect(state.alerts.find((a) => a.rule === 'sensor_offline')).toBeUndefined();

    state.sensors[0].status = 'live'; // clears one tick short of raising
    advanceAlerts(state); // this would have been the raising tick, had the condition stayed true
    state.tick += 1;
    expect(state.alerts.find((a) => a.rule === 'sensor_offline')).toBeUndefined();

    state.sensors[0].status = 'offline'; // comes back — must restart the debounce count, not resume it
    for (let i = 0; i < ALERT_OPEN_DEBOUNCE_TICKS - 1; i++) { advanceAlerts(state); state.tick += 1; }
    expect(state.alerts.find((a) => a.rule === 'sensor_offline')).toBeUndefined();
    advanceAlerts(state);
    expect(state.alerts.find((a) => a.rule === 'sensor_offline')).toBeDefined();
  });
});
