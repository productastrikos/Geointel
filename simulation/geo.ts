import type { LatLng } from '@shared';

/** Great-circle distance in km — the one haversine implementation the whole app shares (engine, planBuilder, relief gaps). */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** A point `t` (0-1) along a multi-segment path — the one path-interpolation implementation shared by
 * the server engine, the static browser engine and the moving-asset map marker. */
export function interpolatePath(path: LatLng[], t: number): LatLng {
  if (path.length < 2) return path[0] ?? [0, 0];
  const segCount = path.length - 1;
  const scaled = Math.min(1, Math.max(0, t)) * segCount;
  const segIndex = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - segIndex;
  const [lat1, lng1] = path[segIndex];
  const [lat2, lng2] = path[segIndex + 1];
  return [lat1 + (lat2 - lat1) * localT, lng1 + (lng2 - lng1) * localT];
}

/** Nearest-point distance from `pos` to a multi-segment road, sampled along the path — simple and
 * accurate enough for the short, few-segment roads this app's fixtures use; avoids a full
 * point-to-segment projection for every road on every village (there are only a handful of each). */
export function pointToPolylineDistanceKm(pos: LatLng, path: LatLng[]): number {
  if (path.length === 0) return Infinity;
  const SAMPLES = 20;
  let best = Infinity;
  for (let i = 0; i <= SAMPLES; i++) {
    const d = haversineKm(pos, interpolatePath(path, i / SAMPLES));
    if (d < best) best = d;
  }
  return best;
}

/** Steps `pos` toward `target` by at most `maxStepKm`, landing exactly on `target` once in range. */
export function moveToward(pos: LatLng, target: LatLng, maxStepKm: number): LatLng {
  const dist = haversineKm(pos, target);
  if (dist <= maxStepKm || dist === 0) return target;
  const t = maxStepKm / dist;
  return [pos[0] + (target[0] - pos[0]) * t, pos[1] + (target[1] - pos[1]) * t];
}
