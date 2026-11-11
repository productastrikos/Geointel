import type { SimulationState } from './types.js';
import { haversineKm } from './geo.js';

const TICKS_PER_SIMULATED_HOUR = 400 / 72;

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function nearestDistrictName(state: SimulationState, pos: [number, number] | undefined): string {
  if (state.districts.length === 0) return 'District';
  if (!pos) return state.districts[0].name;
  let best = state.districts[0];
  let bestKm = Infinity;
  for (const d of state.districts) {
    const km = haversineKm(pos, d.center);
    if (km < bestKm) { bestKm = km; best = d; }
  }
  return best.name;
}

/**
 * Average real response time (requested -> completed) per district, from the live
 * `assistanceRequests`/`incidents` records — replaces the After-Action module's old static
 * `responseTimeByDistrict` seed JSON, which never changed as the scenario ran.
 */
export function liveResponseTimeByDistrict(state: SimulationState): { label: string; value: number }[] {
  const totals = new Map<string, { sum: number; n: number }>();
  for (const r of state.assistanceRequests) {
    if (r.status !== 'completed' || r.completedAtTick === undefined) continue;
    const incident = state.incidents.find((i) => i.id === r.incidentId);
    const district = nearestDistrictName(state, incident?.location.pos);
    const hrs = (r.completedAtTick - r.requestedAtTick) / TICKS_PER_SIMULATED_HOUR;
    const cur = totals.get(district) ?? { sum: 0, n: 0 };
    cur.sum += hrs;
    cur.n += 1;
    totals.set(district, cur);
  }
  return [...totals.entries()]
    .map(([label, { sum, n }]) => ({ label, value: Math.round((sum / n) * 10) / 10 }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Delivered quantity (real, cumulative `deliveredUnits`) against a stable per-item planned target —
 * replaces the old static `suppliesDeliveredVsPlanned` seed JSON. The planned figure is fixed per
 * item (stable hash of its id, not randomised each call) so delivered visibly closes on it as
 * convoys actually arrive, rather than both numbers drifting together.
 */
export function liveSuppliesDeliveredVsPlanned(state: SimulationState): { label: string; delivered: number; planned: number }[] {
  return state.stock.map((s) => ({
    label: s.name,
    delivered: Math.round(s.deliveredUnits),
    planned: 60 + (hashStr(s.id) % 40),
  }));
}
