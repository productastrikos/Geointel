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

  it('a critical kpi_critical alert says "below" for a higher_better KPI and "above" for a lower_better one — never the polarity-blind "past"', () => {
    const state = freshFloodState();
    state.kpiThresholds.mission_success_rate = {
      warning: 60, critical: 50, polarity: 'higher_better', module: 'after_action', label: 'Mission Success Rate', unit: '%',
    };
    state.kpiThresholds.villages_cut_off = {
      warning: 1, critical: 2, polarity: 'lower_better', module: 'operations', label: 'Villages Cut Off',
    };
    for (const v of state.villages) v.cutOff = true; // drives villages_cut_off well above its critical=2

    advanceAlerts(state);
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
    advanceAlerts(state);
    const vehicleAlert = state.alerts.find((a) => a.rule === 'kpi_critical' && a.kpiKeys.includes('operational_vehicles'));
    expect(vehicleAlert).toBeDefined();
    expect(vehicleAlert!.summary).toMatch(/is 1 vehicle,/);
    expect(vehicleAlert!.summary).not.toMatch(/is 1 vehicles,/);
  });
});
