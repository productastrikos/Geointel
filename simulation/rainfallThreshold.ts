import type { SimulationState } from './types.js';
import { quakeRainSlopeRisk } from './compoundRisk.js';
import { setRoadStatus } from './events.js';

type RecordEventFn = (e: { kind: string; entityType: string; entityId?: string; data: Record<string, unknown> }) => void;

/** The whole "how to handle it" answer, kept to three plain steps on purpose — shown in the event feed,
 * the alert and the alert's action list so the duty officer never has to read a paragraph. */
export const RAIN_SIMPLE_STEPS = '1) Close the hill road. 2) Move people below the slope to safe ground. 3) Send the clearance crew once the rain stops.';

export interface RainThreshold {
  rain72hMm: number;
  levelMm: number;
  /** 72h rain as a fraction of the limit; >= 1 means the limit is crossed. */
  ratio: number;
}

/** Slope-failure rainfall limit for the hazards that track rainfall. Landslide uses its own alert level;
 * seismic uses the quake-LOWERED level (shaken slopes fail on less rain, compoundRisk.ts). */
export function rainThreshold(state: SimulationState): RainThreshold | null {
  if (!state.rainfall) return null;
  if (state.hazard === 'landslide') {
    const { last72hMm, alertLevelMm } = state.rainfall;
    return { rain72hMm: last72hMm, levelMm: alertLevelMm, ratio: alertLevelMm > 0 ? last72hMm / alertLevelMm : 0 };
  }
  const risk = quakeRainSlopeRisk(state);
  if (!risk) return null;
  return { rain72hMm: risk.rain72hMm, levelMm: risk.effectiveAlertMm, ratio: risk.ratio };
}

/** Re-arms once rain falls back under this share of the limit, so a reading hovering on the line
 * can't fire the event over and over. */
const REARM_RATIO = 0.9;

/**
 * The rainfall-threshold event: the moment 72h rainfall passes the slope-failure limit, a slope gives
 * way — one open hill road is buried (so cut-off villages / convoys / alerts react through the normal
 * machinery). It reports no incident of its own: the event, the alert and the map marker carry it, and the scripted slides keep ownership of the landslide incidents. Pure observation of
 * real rainfall; fires once per crossing and uses no randomness, so seeded outcomes stay identical.
 */
export function advanceRainfallThreshold(state: SimulationState, recordEvent: RecordEventFn): void {
  const t = rainThreshold(state);
  if (!t) return;
  if (state.rainThresholdCrossed) {
    if (t.ratio < REARM_RATIO) state.rainThresholdCrossed = false;
    return;
  }
  if (t.ratio < 1) return;
  state.rainThresholdCrossed = true;

  // Bury an open road; if none is open (the landslide scenario starts with every road blocked or damaged),
  // a damaged road gives way completely.
  const road = state.roads.find((r) => r.status === 'open') ?? state.roads.find((r) => r.status === 'damaged');
  if (road) setRoadStatus(state, road.id, 'blocked', state.tick);
  const where = road ? ` A slope has come down on ${road.name}.` : '';
  recordEvent({
    kind: 'rainfall.threshold_crossed', entityType: 'Scenario', entityId: road?.id,
    data: {
      rain72hMm: t.rain72hMm, levelMm: t.levelMm, roadId: road?.id,
      message: `Rainfall limit crossed: ${t.rain72hMm} mm in 72 h against a ${t.levelMm} mm limit.${where} What to do: ${RAIN_SIMPLE_STEPS}`,
    },
  });
}
