import type { District, LatLng, Severity } from '@shared';
import { haversineKm } from './geo.js';
import type { SimulationState } from './types.js';

export interface ReliefDistrictProgress {
  district: string;
  familiesIdentified: number;
  familiesReached: number;
  gapSeverity: Severity;
}

export interface ReliefGapPoint {
  id: string;
  name: string;
  pos: LatLng;
  weight: number;
  occupancy: number | null;
  capacity: number | null;
}

const FAMILY_SIZE = 5;
const SEVERITY_WEIGHT: Record<Severity, number> = { low: 0.2, medium: 0.45, high: 0.7, critical: 1 };

function severityFromReachRatio(ratio: number): Severity {
  if (ratio >= 0.85) return 'low';
  if (ratio >= 0.6) return 'medium';
  if (ratio >= 0.35) return 'high';
  return 'critical';
}

/** Nearest baseline district to `pos` by real distance — replaces the old fragile name-substring
 * matching between camp names and district names (the "id mismatch" this module fixes). */
function nearestDistrict(pos: LatLng, districts: District[]): District | undefined {
  if (districts.length === 0) return undefined;
  let best = districts[0];
  let bestD = haversineKm(pos, best.center);
  for (const d of districts.slice(1)) {
    const d2 = haversineKm(pos, d.center);
    if (d2 < bestD) { best = d; bestD = d2; }
  }
  return best;
}

/**
 * Groups live villages by their nearest real district and derives each district's relief progress
 * from actual evacuation/rescue/relief-delivery state — replaces the static, seed-time-only
 * `ReliefDistribution` numbers. Pure function of `state`, so the "Relief tracking" panel and the
 * relief-gap heat layer below can never drift apart: both call this same function.
 */
export function deriveReliefProgress(state: SimulationState): ReliefDistrictProgress[] {
  if (state.districts.length === 0) return [];
  const byDistrict = new Map<string, { identified: number; reached: number }>();
  for (const d of state.districts) byDistrict.set(d.name, { identified: 0, reached: 0 });
  for (const v of state.villages) {
    const d = nearestDistrict(v.pos, state.districts);
    if (!d) continue;
    const bucket = byDistrict.get(d.name)!;
    bucket.identified += Math.ceil(v.population / FAMILY_SIZE);
    const helped = v.evacuated + v.rescued + (v.reliefDelivered ? v.vulnerable : 0);
    bucket.reached += Math.ceil(helped / FAMILY_SIZE);
  }
  return state.districts.map((d) => {
    const bucket = byDistrict.get(d.name)!;
    const identified = Math.max(1, bucket.identified);
    const reached = Math.min(bucket.reached, identified);
    return { district: d.name, familiesIdentified: identified, familiesReached: reached, gapSeverity: severityFromReachRatio(reached / identified) };
  });
}

/**
 * Relief camps weighted by live unmet need for the heat layer — occupancy fill (live) blended with
 * the live relief gap of the camp's own nearest district (from `deriveReliefProgress` above), so the
 * heat layer and the relief-progress panel always describe the same ground truth.
 */
export function deriveReliefGapPoints(state: SimulationState): ReliefGapPoint[] {
  const progress = deriveReliefProgress(state);
  return state.reliefCamps.map((c) => {
    const d = nearestDistrict(c.pos, state.districts);
    const districtGap = d ? progress.find((p) => p.district === d.name) : undefined;
    const occupancyRatio = c.capacity > 0 ? c.occupancy / c.capacity : 0;
    const gapWeight = districtGap ? SEVERITY_WEIGHT[districtGap.gapSeverity] : 0.4;
    const weight = Math.min(1, Math.max(0, 0.5 * occupancyRatio + 0.5 * gapWeight));
    return {
      id: c.id, name: c.name, pos: c.pos, weight: Math.round(weight * 100) / 100,
      occupancy: c.capacity > 0 ? Math.round((100 * c.occupancy) / c.capacity) : null,
      capacity: c.capacity || null,
    };
  });
}
