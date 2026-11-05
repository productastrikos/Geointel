import { prisma } from '../../db.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { ensureEngine } from '../../simulation/engine.js';
import type { HazardMode, LatLng } from '@shared';

export interface PlanSuggestion {
  assetId: string;
  assetName: string;
  category: string;
  distanceKm: number;
  etaHours: number;
  routeName: string | null;
  pos: LatLng;
}

function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Suggests the nearest Available asset matching `need` to the target point, reading live from the
 * simulation engine's in-memory asset list (not Postgres) — since the engine now owns asset
 * status/position. Distance is a plain haversine great-circle calculation (no PostGIS needed once the
 * candidate set lives in memory).
 */
export async function suggestPlan(hazard: HazardMode, need: string, target: LatLng): Promise<PlanSuggestion | null> {
  const engine = await ensureEngine(hazard);
  if (!engine) return null;

  const needle = need.toLowerCase();
  const candidates = engine.state.assets.filter((a) => a.status === 'Available' && a.category.toLowerCase().includes(needle));
  if (candidates.length === 0) return null;

  let best = candidates[0];
  let bestDistanceKm = haversineKm(target, best.pos);
  for (const a of candidates.slice(1)) {
    const d = haversineKm(target, a.pos);
    if (d < bestDistanceKm) {
      best = a;
      bestDistanceKm = d;
    }
  }
  const distanceKm = Math.round(bestDistanceKm * 10) / 10;
  // Mountain/road terrain assumption: 25 km/h effective ground speed, floor of 0.5h.
  const etaHours = Math.max(0.5, Math.round((distanceKm / 25) * 10) / 10);

  const scenarioId = await resolveScenarioId(hazard);
  const nearestRoute = scenarioId
    ? await prisma.logisticsRoute.findFirst({ where: { scenarioId, status: 'open' }, select: { name: true } })
    : null;

  return {
    assetId: best.id, assetName: best.name, category: best.category,
    distanceKm, etaHours, routeName: nearestRoute?.name ?? null, pos: best.pos,
  };
}
