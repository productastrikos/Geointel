import type {
  AlertRecord, AlertEntityRef, AlertSeverityValue, KpiModule, HazardMode, LatLng,
} from '@shared';
import { deriveKpis } from './kpiDerive.js';
import { computeKpiStatus } from './kpiStatus.js';
import { aftershockOutlook, quakeRainSlopeRisk, pct } from './compoundRisk.js';
import { rainThreshold, RAIN_SIMPLE_STEPS } from './rainfallThreshold.js';
import { FELT_TREMOR_MAGNITUDE, TREMOR_SIMPLE_STEPS } from './tremors.js';
import type { SimulationState, LiveTask } from './types.js';

const HAZARD_CODE: Record<HazardMode, string> = { cyclone: 'CYC', flood: 'FLD', landslide: 'LND', seismic: 'SEI' };
const SEVERITY_RANK: Record<AlertSeverityValue, number> = { info: 0, medium: 1, high: 2, critical: 3 };
/** How many consecutive ticks a condition must stay clear before its alert auto-resolves — the
 * hysteresis that stops alerts flapping open/closed on a borderline reading. */
const HYSTERESIS_TICKS = 10;
/** How many consecutive ticks a condition must stay true before it actually raises an alert. */
export const ALERT_OPEN_DEBOUNCE_TICKS = 5;

// Duplicated from src/lib/format.ts rather than imported — this isomorphic package never imports
// from the client-only src/ tree (same reason TICKS_PER_SIMULATED_HOUR is duplicated elsewhere).
const IRREGULAR_SINGULAR: Record<string, string> = { people: 'person' };
const INVARIANT_UNITS = new Set(['%', 'Mw', 'sq km', 'items short', 'families/day', 'personnel']);
function pluralizeUnit(unit: string, value: number): string {
  if (INVARIANT_UNITS.has(unit)) return unit;
  if (Math.round(value) !== 1) return unit;
  return IRREGULAR_SINGULAR[unit] ?? (unit.endsWith('s') ? unit.slice(0, -1) : unit);
}

interface AlertCondition {
  dedupeKey: string;
  rule: string;
  severity: AlertSeverityValue;
  module: KpiModule;
  title: string;
  summary: string;
  pos?: LatLng;
  kpiKeys: string[];
  entityRefs: AlertEntityRef[];
  peopleAffected?: number;
  assetsAffected?: number;
}

type AlertRule = (state: SimulationState) => AlertCondition[];

function kpiCriticalRule(state: SimulationState): AlertCondition[] {
  const kpis = deriveKpis(state);
  const out: AlertCondition[] = [];
  for (const [key, info] of Object.entries(state.kpiThresholds)) {
    const value = kpis[key];
    if (value === undefined) continue;
    // Same status function the card/drawer/API use (simulation/kpiStatus.ts) — never a second,
    // independently-drifting "is this critical" copy.
    const { status } = computeKpiStatus(info.label, value, info.unit, info.polarity, info.target ?? null, info.warning, info.critical);
    if (status !== 'critical') continue;
    // "past the limit" reads as "exceeded" either way, which is backwards for a higher_better KPI
    // whose critical state is a value too LOW, not too high — say which side of the limit it's on.
    const comparisonWord = info.polarity === 'higher_better' ? 'below' : info.polarity === 'lower_better' ? 'above' : 'outside';
    const valueUnit = info.unit ? ` ${pluralizeUnit(info.unit, value)}` : '';
    const criticalUnit = info.unit ? ` ${pluralizeUnit(info.unit, info.critical)}` : '';
    out.push({
      dedupeKey: `kpi:${key}`, rule: 'kpi_critical', severity: 'critical', module: info.module,
      title: `${info.label} at critical level`,
      summary: `${info.label} is ${value}${valueUnit}, ${comparisonWord} the ${info.critical}${criticalUnit} critical limit.`,
      kpiKeys: [key], entityRefs: [],
    });
  }
  return out;
}

function riverAboveDangerRule(state: SimulationState): AlertCondition[] {
  if (!state.riverLevel) return [];
  const { current, dangerMark } = state.riverLevel;
  if (current <= dangerMark) return [];
  const severity: AlertSeverityValue = current >= dangerMark * 1.3 ? 'critical' : current >= dangerMark * 1.1 ? 'high' : 'medium';
  return [{
    dedupeKey: 'river_level', rule: 'river_above_danger', severity, module: 'situational_awareness',
    title: 'River above danger mark',
    summary: `River level ${current.toFixed(2)}m is above the ${dangerMark.toFixed(2)}m danger mark.`,
    kpiKeys: ['river_level_vs_danger_mark'], entityRefs: [],
  }];
}

function sensorOfflineRule(state: SimulationState): AlertCondition[] {
  return state.sensors.filter((s) => s.status === 'offline').map((s) => ({
    dedupeKey: `sensor:${s.id}`, rule: 'sensor_offline', severity: 'medium' as const, module: 'situational_awareness' as const,
    title: `${s.name} offline`, summary: `${s.name} (${s.kind}) has stopped reporting.`,
    pos: s.pos, kpiKeys: [], entityRefs: [{ kind: 'sensor' as const, id: s.id, label: s.name }],
  }));
}

function roadBlockedRule(state: SimulationState): AlertCondition[] {
  const roads = state.roads.filter((r) => r.status === 'blocked').map((r) => ({
    dedupeKey: `road:${r.id}`, rule: 'road_blocked', severity: 'high' as const, module: 'operations' as const,
    title: `${r.name} blocked`, summary: `${r.name} (${r.kind}) is blocked — rerouting may be needed.`,
    kpiKeys: ['blocked_routes', 'villages_cut_off'], entityRefs: [{ kind: 'route' as const, id: r.id, label: r.name }],
  }));
  const infra = state.infraPoints.filter((p) => p.status !== 'open').map((p) => ({
    dedupeKey: `infra:${p.id}`, rule: 'infra_damaged', severity: 'high' as const, module: 'operations' as const,
    title: `${p.name} ${p.status}`, summary: `${p.name} (${p.kind}) is ${p.status}.`,
    pos: p.pos, kpiKeys: ['infrastructure_damage'], entityRefs: [{ kind: 'route' as const, id: p.id, label: p.name }],
  }));
  return [...roads, ...infra];
}

function shelterOvercrowdedRule(state: SimulationState): AlertCondition[] {
  return state.reliefCamps.filter((c) => c.capacity > 0 && c.occupancy / c.capacity > 0.8).map((c) => {
    const ratio = c.occupancy / c.capacity;
    return {
      dedupeKey: `camp:${c.id}`, rule: 'shelter_overcrowded', severity: (ratio >= 0.95 ? 'critical' : 'high') as AlertSeverityValue,
      module: 'resources' as const, title: `${c.name} over 80% capacity`,
      summary: `${c.name} is at ${Math.round(ratio * 100)}% occupancy (${c.occupancy}/${c.capacity}).`,
      pos: c.pos, peopleAffected: c.occupancy, kpiKeys: ['shelter_capacity_utilization'],
      entityRefs: [{ kind: 'camp' as const, id: c.id, label: c.name }],
    };
  });
}

function stockLowRule(state: SimulationState): AlertCondition[] {
  // Days of cover only means something for consumables (food, water, medicines). Tarpaulins, rescue
  // kits and satellite phones are issued out, not burned on a clock, so "0.3 days of cover" was a
  // false Critical that dominated the Attention banner.
  return state.stock.filter((s) => /food|water|medic/i.test(s.name) && s.hoursLeft < 48).map((s) => ({
    dedupeKey: `stock:${s.id}`, rule: 'stock_low', severity: (s.hoursLeft < 24 ? 'critical' : 'medium') as AlertSeverityValue,
    module: 'resources' as const, title: `${s.name} below 2 days of cover`,
    summary: `${s.name} has ${Math.round(s.hoursLeft)}h of cover left (${Math.round(s.pct)}%).`,
    kpiKeys: ['food_water_stock'], entityRefs: [{ kind: 'asset' as const, id: s.id, label: s.name }],
  }));
}

function teamOverdutyRule(state: SimulationState): AlertCondition[] {
  return state.ndrfTeams.filter((t) => t.dutyHours > 12 && t.status !== 'Completed').map((t) => ({
    dedupeKey: `team:${t.id}`, rule: 'team_overduty', severity: (t.dutyHours > 18 ? 'high' : 'medium') as AlertSeverityValue,
    module: 'ndrf' as const, title: `${t.battalion} past 12 duty hours`,
    summary: `${t.battalion} has been on duty for ${t.dutyHours.toFixed(1)}h.`,
    pos: t.pos, kpiKeys: ['team_duty_hours'], entityRefs: [{ kind: 'team' as const, id: t.id, label: t.battalion }],
  }));
}

/** A convoy stuck mid-route while any road is blocked — the honest proxy available: nothing else in
 * this build tracks a convoy's own expected-vs-actual schedule yet. */
function convoyDelayedRule(state: SimulationState): AlertCondition[] {
  const anyBlocked = state.roads.some((r) => r.status === 'blocked');
  if (!anyBlocked) return [];
  return state.convoys.filter((c) => !c.delivered && c.progress > 0).map((c) => ({
    dedupeKey: `convoy:${c.id}`, rule: 'convoy_delayed', severity: 'medium' as const, module: 'operations' as const,
    title: `Convoy to ${c.destination} delayed`,
    summary: `Convoy carrying ${c.load} from ${c.origin} to ${c.destination} is delayed by a blocked route.`,
    pos: c.pos, kpiKeys: ['unmet_relief_requirements'], entityRefs: [{ kind: 'convoy' as const, id: c.id, label: `${c.origin} → ${c.destination}` }],
  }));
}

function aftershockRule(state: SimulationState): AlertCondition[] {
  return state.aftershocks
    .filter((a) => a.magnitude >= 5 && state.tick - a.tick <= 60)
    .map((a) => ({
      dedupeKey: `aftershock:${a.tick}`, rule: 'aftershock', severity: (a.magnitude >= 6 ? 'critical' : 'high') as AlertSeverityValue,
      module: 'situational_awareness' as const, title: `Magnitude ${a.magnitude.toFixed(1)} aftershock`,
      summary: `An M${a.magnitude.toFixed(1)} aftershock occurred at tick ${a.tick}.`,
      kpiKeys: ['aftershock_count', 'aftershock_max_magnitude'], entityRefs: [],
    }));
}

/** FORECAST (not a reaction): the chance of a damaging M5+ aftershock in the next 24h, from the main
 * shock alone (compoundRisk.ts, Reasenberg–Jones). Raised while that chance stays meaningful so the
 * duty officer is told *before* the next shake that cleared structures are not yet safe. */
function aftershockOutlookRule(state: SimulationState): AlertCondition[] {
  const outlook = aftershockOutlook(state);
  if (!outlook) return [];
  const [w24, w72] = outlook.windows;
  const p24 = pct(w24.probability);
  if (p24 < 20) return [];
  const severity: AlertSeverityValue = p24 >= 50 ? 'high' : 'medium';
  return [{
    dedupeKey: 'aftershock_outlook', rule: 'aftershock_outlook', severity, module: 'situational_awareness',
    // Title stays fixed (it is written once when the alert opens); the live numbers are in the summary.
    title: `Aftershock outlook: M${outlook.minMagnitude}+ aftershock possible in the next 24h`,
    summary: `Forecast from the M${outlook.mainMagnitude.toFixed(1)} main shock (${outlook.daysSinceMainShock.toFixed(1)} days ago): `
      + `${p24}% chance of at least one M${outlook.minMagnitude}+ aftershock in the next 24h, ${pct(w72.probability)}% in the next 72h. Generic Reasenberg–Jones model — an estimate, not a prediction of timing.`,
    kpiKeys: ['aftershock_count', 'aftershock_max_magnitude'], entityRefs: [],
  }];
}

/** FORECAST: rain falling on quake-weakened slopes. Rainfall alone is below the usual landslide alert
 * level, but shaking lowers that level, so the same rain can now trigger slides and river-damming. */
function quakeRainSlopeRule(state: SimulationState): AlertCondition[] {
  const risk = quakeRainSlopeRisk(state);
  if (!risk || risk.level === 'low') return [];
  const severity: AlertSeverityValue = risk.level === 'critical' ? 'critical' : risk.level === 'high' ? 'high' : 'medium';
  const levelWord = risk.level === 'critical' ? 'has crossed' : 'is approaching';
  const where = risk.districts.length > 0 ? ` Slopes nearest the epicentre: ${risk.districts.join(', ')}.` : '';
  return [{
    dedupeKey: 'quake_rain_slope', rule: 'quake_rain_slope', severity, module: 'situational_awareness',
    title: 'Landslide risk: rain falling on quake-weakened slopes',
    summary: `72h rainfall ${risk.rain72hMm}mm ${levelWord} the quake-lowered alert level of ${risk.effectiveAlertMm}mm `
      + `(normally ${risk.normalAlertMm}mm; ${risk.reductionPct}% lower while slopes are shaken).${where}`
      + (risk.level === 'high' || risk.level === 'critical' ? ` What to do: ${RAIN_SIMPLE_STEPS}` : ''),
    kpiKeys: [], entityRefs: [],
  }];
}

/** Landslide: 72h rainfall closing in on, then past, the slope-failure limit. The seismic equivalent is
 * `quakeRainSlopeRule` above (same limit, lowered by the quake), so this one stays landslide-only. */
function rainfallThresholdRule(state: SimulationState): AlertCondition[] {
  if (state.hazard !== 'landslide') return [];
  const t = rainThreshold(state);
  if (!t || t.ratio < 0.8) return [];
  const crossed = t.ratio >= 1;
  return [{
    dedupeKey: 'rain_threshold', rule: 'rain_threshold', severity: crossed ? 'critical' : 'medium', module: 'situational_awareness',
    title: crossed ? 'Rainfall limit crossed — slopes may fail' : 'Rainfall nearing the slope-failure limit',
    summary: `72h rainfall is ${t.rain72hMm} mm against a ${t.levelMm} mm limit (${Math.round(t.ratio * 100)}%). `
      + (crossed ? `What to do: ${RAIN_SIMPLE_STEPS}` : 'What to do: get the clearance crew and road-closure signs ready.'),
    kpiKeys: [], entityRefs: [],
  }];
}

/** Seismic: a tremor strong enough to be felt widely. Raised for a short while after it happens. */
function feltTremorRule(state: SimulationState): AlertCondition[] {
  return (state.tremors ?? [])
    .filter((m) => m.magnitude >= FELT_TREMOR_MAGNITUDE && state.tick - m.tick <= 60)
    .map((m) => ({
      dedupeKey: `tremor:${m.tick}`, rule: 'felt_tremor', severity: 'medium' as AlertSeverityValue,
      module: 'situational_awareness' as const, title: `M${m.magnitude.toFixed(1)} tremor felt`,
      summary: `An M${m.magnitude.toFixed(1)} tremor was felt. What to do: ${TREMOR_SIMPLE_STEPS}`,
      kpiKeys: [], entityRefs: [],
    }));
}

/** A real inter-agency request (`simulation/rules.ts`'s `advanceRequests`) still open past its own SLA,
 * plus any incident assistance request (`simulation/assistance.ts`) still unanswered (status still
 * 'requested', no approve/reject/unavailable decision yet) past its own SLA — both are "a request
 * unanswered beyond its limit," so both raise the same alert rule. */
function requestOverdueRule(state: SimulationState): AlertCondition[] {
  const interagency = state.requests
    .filter((r) => !r.fulfilled && state.tick - r.createdAtTick > r.slaTicks)
    .map((r) => {
      const hoursOpen = Math.round(((state.tick - r.createdAtTick) / r.slaTicks) * r.slaHours * 10) / 10;
      return {
        dedupeKey: `request:${r.id}`, rule: 'request_overdue', severity: 'high' as const, module: 'operations' as const,
        title: `${r.need} request overdue`,
        summary: `${r.agency}'s request for ${r.need} has been open ~${hoursOpen}h, past its ${r.slaHours}h limit.`,
        kpiKeys: ['interagency_requests_fulfilled'], entityRefs: [],
      };
    });
  const assistance = state.assistanceRequests
    .filter((r) => r.status === 'requested' && state.tick - r.requestedAtTick > r.slaTicks)
    .map((r) => {
      const hoursOpen = Math.round(((state.tick - r.requestedAtTick) / r.slaTicks) * r.slaHours * 10) / 10;
      return {
        dedupeKey: `assistance:${r.id}`, rule: 'request_overdue', severity: 'high' as const, module: 'operations' as const,
        title: `${r.assistanceTypeLabel} request unanswered`,
        summary: `${r.requestingAgency}'s request for ${r.assistanceTypeLabel} (${r.id}) has been unanswered for ~${hoursOpen}h, past its ${r.slaHours}h limit.`,
        kpiKeys: ['interagency_requests_fulfilled'], entityRefs: [],
      };
    });
  return [...interagency, ...assistance];
}

const ALERT_RULES: AlertRule[] = [
  kpiCriticalRule, riverAboveDangerRule, sensorOfflineRule, roadBlockedRule, shelterOvercrowdedRule,
  stockLowRule, teamOverdutyRule, convoyDelayedRule, aftershockRule, aftershockOutlookRule, quakeRainSlopeRule, rainfallThresholdRule, feltTremorRule, requestOverdueRule,
];

/**
 * Advances the alert engine by one tick: evaluates every rule against the current state, opens a new
 * stateful `AlertRecord` for any condition seen for the first time (deduped by `dedupeKey`), updates
 * (and escalates the severity of) any already-open alert whose condition is still active, and — once
 * a condition has been clear for `HYSTERESIS_TICKS` consecutive ticks, not just one — auto-resolves
 * it. Snoozed alerts un-snooze early if they worsen or if any new Critical alert appears this tick.
 */
export function advanceAlerts(state: SimulationState): void {
  const tick = state.tick;
  const activeConditions = ALERT_RULES.flatMap((rule) => rule(state));
  const activeKeys = new Set(activeConditions.map((c) => c.dedupeKey));
  let newCriticalRaisedThisTick = false;

  for (const cond of activeConditions) {
    const existing = state.alerts.find((a) => a.dedupeKey === cond.dedupeKey && a.status !== 'resolved');
    if (existing) {
      existing.lastSeenTick = tick;
      existing.clearStreak = 0;
      existing.summary = cond.summary;
      if (SEVERITY_RANK[cond.severity] > SEVERITY_RANK[existing.severity]) {
        existing.severity = cond.severity;
        existing.history.push({ at: state.at, tick, kind: 'updated', note: `Severity increased to ${cond.severity}.` });
        if (cond.severity === 'critical') newCriticalRaisedThisTick = true;
      }
      continue;
    }
    // Noise limiting: a condition must stay continuously true for ALERT_OPEN_DEBOUNCE_TICKS before it
    // actually becomes an alert — a single borderline-crossing tick (sensor jitter, a KPI wobbling
    // exactly on its threshold) never raises one on its own.
    const streak = (state.pendingAlertStreaks[cond.dedupeKey] ?? 0) + 1;
    state.pendingAlertStreaks[cond.dedupeKey] = streak;
    if (streak < ALERT_OPEN_DEBOUNCE_TICKS) continue;

    delete state.pendingAlertStreaks[cond.dedupeKey];
    state.alertSeq += 1;
    const record: AlertRecord = {
      id: `ALR-${HAZARD_CODE[state.hazard]}-${String(state.alertSeq).padStart(5, '0')}`,
      dedupeKey: cond.dedupeKey, rule: cond.rule, severity: cond.severity, status: 'new',
      module: cond.module, hazard: state.hazard, title: cond.title, summary: cond.summary,
      place: cond.entityRefs[0]?.label, pos: cond.pos, kpiKeys: cond.kpiKeys, entityRefs: cond.entityRefs,
      peopleAffected: cond.peopleAffected, assetsAffected: cond.assetsAffected,
      raisedAtTick: tick, raisedAt: state.at, lastSeenTick: tick, clearStreak: 0,
      history: [{ at: state.at, tick, kind: 'raised' }],
    };
    state.alerts.push(record);
    if (cond.severity === 'critical') newCriticalRaisedThisTick = true;
  }

  // A condition that's no longer true never gets to keep partial credit toward the debounce window.
  for (const key of Object.keys(state.pendingAlertStreaks)) {
    if (!activeKeys.has(key)) delete state.pendingAlertStreaks[key];
  }

  for (const alert of state.alerts) {
    if (alert.status === 'resolved' || activeKeys.has(alert.dedupeKey)) continue;
    alert.clearStreak += 1;
    if (alert.clearStreak >= HYSTERESIS_TICKS) {
      alert.status = 'resolved';
      alert.resolvedAtTick = tick;
      alert.resolvedAt = state.at;
      alert.history.push({ at: state.at, tick, kind: 'resolved', note: 'Condition cleared automatically.' });
    }
  }

  for (const alert of state.alerts) {
    if (!alert.snoozedUntilTick) continue;
    const worsenedSinceSnooze = alert.snoozedAtSeverity !== undefined && SEVERITY_RANK[alert.severity] > SEVERITY_RANK[alert.snoozedAtSeverity];
    if (tick >= alert.snoozedUntilTick || worsenedSinceSnooze || newCriticalRaisedThisTick) {
      alert.snoozedUntilTick = undefined;
      alert.snoozedAtSeverity = undefined;
    }
  }
}

// ---- Discrete mutation primitives the drill-down panel's actions call ----

function findAlert(state: SimulationState, alertId: string): AlertRecord | undefined {
  return state.alerts.find((a) => a.id === alertId);
}

export function acknowledgeAlert(state: SimulationState, alertId: string, by: string): AlertRecord | undefined {
  const alert = findAlert(state, alertId);
  if (!alert || alert.status === 'resolved') return alert;
  alert.status = 'acknowledged';
  alert.acknowledgedBy = by;
  alert.history.push({ at: state.at, tick: state.tick, kind: 'acknowledged', note: `Acknowledged by ${by}.` });
  return alert;
}

export function assignAlert(state: SimulationState, alertId: string, agency: string): AlertRecord | undefined {
  const alert = findAlert(state, alertId);
  if (!alert || alert.status === 'resolved') return alert;
  alert.status = 'assigned';
  alert.assignedAgency = agency;
  alert.history.push({ at: state.at, tick: state.tick, kind: 'assigned', note: `Assigned to ${agency}.` });
  return alert;
}

const SEVERITY_ORDER: AlertSeverityValue[] = ['info', 'medium', 'high', 'critical'];

export function escalateAlert(state: SimulationState, alertId: string): AlertRecord | undefined {
  const alert = findAlert(state, alertId);
  if (!alert || alert.status === 'resolved') return alert;
  const next = SEVERITY_ORDER[Math.min(SEVERITY_ORDER.length - 1, SEVERITY_ORDER.indexOf(alert.severity) + 1)];
  alert.severity = next;
  alert.history.push({ at: state.at, tick: state.tick, kind: 'escalated', note: `Escalated to ${next}.` });
  return alert;
}

export function resolveAlert(state: SimulationState, alertId: string, note: string): AlertRecord | undefined {
  const alert = findAlert(state, alertId);
  if (!alert) return alert;
  alert.status = 'resolved';
  alert.resolvedAtTick = state.tick;
  alert.resolvedAt = state.at;
  alert.history.push({ at: state.at, tick: state.tick, kind: 'resolved', note });
  return alert;
}

export function snoozeAlert(state: SimulationState, alertId: string, minutes = 15): AlertRecord | undefined {
  const alert = findAlert(state, alertId);
  if (!alert || alert.status === 'resolved') return alert;
  alert.snoozedUntilTick = state.tick + minutes * 60;
  alert.snoozedAtSeverity = alert.severity;
  alert.history.push({ at: state.at, tick: state.tick, kind: 'snoozed', note: `Snoozed for ${minutes} minutes.` });
  return alert;
}

/** The drill-down's "Apply" button on a recommended action — creates a real task, not just a toast. */
export function createFollowUpTask(state: SimulationState, alertId: string, actionText: string, ownerAgency: string): LiveTask {
  const alert = findAlert(state, alertId);
  const teamId = alert?.entityRefs.find((r) => r.kind === 'team')?.id;
  const targetTeam = teamId ? state.ndrfTeams.find((t) => t.id === teamId) : state.ndrfTeams.find((t) => t.status === 'Assigned');
  const task: LiveTask = {
    id: `alert-task-${alertId}-${state.tasks.length}`, teamId: targetTeam?.id ?? 'unassigned', targetEtaHours: 4, completed: false,
  };
  state.tasks.push(task);
  if (alert) alert.history.push({ at: state.at, tick: state.tick, kind: 'task_created', note: `${actionText} (${ownerAgency})` });
  return task;
}
