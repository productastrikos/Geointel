import type { HazardMode } from '@shared';

export type RouteRisk = 'low' | 'medium' | 'high';

export interface RouteOpt {
  id: string;
  mode: string;
  via: string;
  etaH: number;
  capacity: number;
  risk: RouteRisk;
  /** 0-100 overall suitability: weighs ETA, risk, capacity and whether the route is open. */
  score: number;
  unavailable?: string;
  recommendNote?: string;
}

export const ROUTES: Record<HazardMode, RouteOpt[]> = {
  flood: [
    { id: 'heli', mode: 'Helicopter (IAF)', via: 'Direct · Jorhat airbase', etaH: 0.9, capacity: 15, risk: 'low', score: 91 },
    { id: 'boat', mode: 'Rescue boat (NDRF)', via: 'Brahmaputra tributary network', etaH: 1.8, capacity: 40, risk: 'low', score: 88 },
    { id: 'road', mode: 'Road convoy', via: 'NH-15 → Pasighat bypass', etaH: 3.2, capacity: 120, risk: 'medium', score: 62 },
  ],
  landslide: [
    { id: 'heli', mode: 'Helicopter (IAF)', via: 'Direct · Tezpur airbase', etaH: 1.2, capacity: 12, risk: 'medium', score: 84, recommendNote: 'Cloud ceiling ≥ 1200 ft — flyable' },
    { id: 'detour', mode: 'Road detour (BRO)', via: 'NH-13 alt via Tenga', etaH: 5.1, capacity: 80, risk: 'medium', score: 70 },
    { id: 'foot', mode: 'Foot + BRO team', via: 'Trail via ridge path', etaH: 8.0, capacity: 20, risk: 'high', score: 38 },
  ],
  seismic: [
    { id: 'heli', mode: 'Helicopter + USAR', via: 'Direct · Lilabari airbase', etaH: 0.8, capacity: 14, risk: 'low', score: 94 },
    { id: 'road', mode: 'Road convoy (NDRF)', via: 'NH-415 → Naharlagun', etaH: 2.4, capacity: 60, risk: 'medium', score: 78 },
    { id: 'road2', mode: 'State road (SDRF)', via: 'SH-2 → Itanagar', etaH: 3.1, capacity: 40, risk: 'medium', score: 65 },
  ],
  cyclone: [
    { id: 'bus2', mode: 'Bus + NDRF escort', via: 'SH-6 → Khambhalia', etaH: 2.8, capacity: 150, risk: 'low', score: 85 },
    { id: 'road', mode: 'Road evacuation bus', via: 'NH-51 → Jamnagar', etaH: 2.2, capacity: 200, risk: 'medium', score: 72, unavailable: 'NH-51 blocked km 42 — detour +1.4h' },
    { id: 'cg', mode: 'Coast Guard vessel', via: 'Sea route · Okha port', etaH: 3.5, capacity: 120, risk: 'medium', score: 69 },
  ],
};

export const AGENCIES: Record<HazardMode, string[]> = {
  flood: ['NDRF', 'IAF', 'State SDRF', 'Health Dept', 'District Admin'],
  landslide: ['NDRF', 'IAF', 'BRO', 'Health Dept', 'District Admin'],
  seismic: ['NDRF', 'IAF', 'SDRF', 'Health Dept', 'District Admin'],
  cyclone: ['NDRF', 'IAF', 'Coast Guard', 'Health Dept', 'District Admin'],
};

export const FALLBACK_TRIGGER: Record<HazardMode, string> = {
  flood: 'River at Pasighat exceeded danger mark',
  cyclone: 'Landfall imminent · Dwarka coastal belt',
  landslide: 'NH-13 blocked · Kameng valley slide',
  seismic: 'M6.2 · Itanagar-Naharlagun zone',
};

export const WHY: Record<string, string> = {
  heli: 'Fastest ETA · direct route · airbase on standby',
  boat: 'High capacity · safest in inundated terrain',
  road: 'Maximum capacity · recommended if road open',
  detour: 'BRO crew already deployed · road access confirmed',
  bus2: 'Only clear route · NDRF escort secured',
  road2: 'State road open · SDRF pre-positioned',
  foot: 'Last resort · extreme terrain conditions',
  cg: 'Coastal assets on standby · port accessible',
};

/** The best-scoring route that is actually open. */
export function recommendedRoute(hazard: HazardMode): RouteOpt {
  const routes = ROUTES[hazard];
  return routes.reduce((best, r) => (!r.unavailable && r.score > best.score ? r : best), routes[0]);
}

export const RISK_LABEL: Record<RouteRisk, string> = { low: 'Low risk', medium: 'Medium risk', high: 'High risk' };

// ---------------------------------------------------------------------------
// Execution timeline — derived from the moment the plan was authorised, so every viewer
// (Commander, Admin, the proposing officer, the agencies concerned) sees the same progress.
// ---------------------------------------------------------------------------
export type AgencyProgress = 'notified' | 'accepted' | 'en_route' | 'done';
const ACCEPT_MS = 3000, ROUTE_MS = 8000, DONE_MS = 16000, STAGGER_MS = 2500;

export function execProgress(agencies: string[], elapsedMs: number) {
  const status: Record<string, AgencyProgress> = {};
  let done = 0;
  agencies.forEach((a, i) => {
    const t = elapsedMs - i * STAGGER_MS;
    status[a] = t >= DONE_MS ? 'done' : t >= ROUTE_MS ? 'en_route' : t >= ACCEPT_MS ? 'accepted' : 'notified';
    if (status[a] === 'done') done += 1;
  });
  return { status, done, total: agencies.length, finished: done === agencies.length };
}

/** Is this signed-in user someone who needs to follow the plan? */
export function isConcernedWith(
  user: { id: string; role: string; agencyName?: string | null } | null | undefined,
  plan: { requestedBy: { id: string }; agencies: string[] },
): boolean {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'commander') return true;
  if (plan.requestedBy.id === user.id) return true;
  if (user.role !== 'agency_officer') return false;
  const mine = (user.agencyName ?? '').toLowerCase();
  if (!mine) return false;
  return plan.agencies.some((a) => {
    const n = a.toLowerCase();
    return mine.includes(n) || n.includes(mine) || (n === 'iaf' && /air force/.test(mine));
  });
}
