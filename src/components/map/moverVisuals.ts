import L from 'leaflet';
import type { LatLng, ScenarioData } from '@shared';

export type MoverKind = 'team' | 'vehicle' | 'boat' | 'helicopter';

/** Cosmetic only — a plain-language ETA label on the drill-down card, not fed back into simulation
 * state. Rough assumed travel speed per asset kind, km/h. */
export const MOVER_SPEED_KMH: Record<MoverKind, number> = {
  helicopter: 180, boat: 15, vehicle: 40, team: 4,
};

export const MOVER_SYMBOL: Record<MoverKind, string> = {
  team: '\u{1F9CD}', vehicle: '\u{1F69A}', boat: '\u{26F5}', helicopter: '\u{1F681}',
};

export const MOVER_LABEL: Record<MoverKind, string> = {
  team: 'Team', vehicle: 'Vehicle', boat: 'Boat', helicopter: 'Helicopter',
};

/** The one status line shown for any mover, wherever its leg/ETA appears (map tooltip, selected-
 * asset card) — the single place that decides "Halted" vs "On task"/"Arrived" vs "En route · ETA Nm",
 * so a mover is never shown "En route" alongside "ETA 0 min" (brief: that pairing is a bug, never a
 * real state). The engine recomputes `etaMinutes` for a mover's *next* leg the same tick it arrives at
 * the previous one, but the one tick right before arrival can still report a sub-minute ETA that rounds
 * to 0 while `legLabel` still names the leg it's about to finish — this is where that's caught instead
 * of showing a contradictory "En route via X · ETA 0 min". */
export function moverStatusLine(m: { legLabel?: string; stalled?: boolean; etaMinutes?: number }): string {
  if (m.stalled) return m.legLabel ?? 'Halted';
  const arriving = m.etaMinutes !== undefined && m.etaMinutes <= 0;
  if (arriving) {
    const label = m.legLabel ?? '';
    if (/^en route via (.+)$/i.test(label)) return `On task — arrived via ${label.replace(/^en route via /i, '')}`;
    if (/^to (.+)$/i.test(label)) return `Arrived at ${label.replace(/^to /i, '')}`;
    if (/^returning to (.+)$/i.test(label)) return `On task — arrived at ${label.replace(/^returning to /i, '')}`;
    return 'On task';
  }
  const label = m.legLabel ?? 'En route';
  return m.etaMinutes !== undefined ? `${label} · ETA ${m.etaMinutes} min` : label;
}

/** Shared kind->tone mapping so every module's map colours movers the same way. */
export const MOVER_TONE: Record<MoverKind, 'accent' | 'warning' | 'info' | 'danger'> = {
  team: 'accent', vehicle: 'warning', boat: 'info', helicopter: 'danger',
};

/** Purely visual pace of the on-map glide — independent of the real per-tick simulation rate, which
 * stays untouched (see simulation/rules.ts MOVER_PROGRESS_PER_TICK). Fast enough that motion reads
 * clearly within a ~30s glance at 1x. */
export const VISUAL_PROGRESS_PER_SECOND = 0.012;

const EARTH_RADIUS_KM = 6371;

export function haversineKm(a: LatLng, b: LatLng): number {
  const [lat1, lng1] = a;
  const [lat2, lng2] = b;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathLengthKm(path: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) total += haversineKm(path[i - 1], path[i]);
  return total;
}

const NEAREST_PLACE_RADIUS_KM = 5;

/** Engine positions are raw lat/lng, not a place name — there is no reverse-geocoder here, only the
 * scenario's own named settlements/infra points. This finds the closest one and reports it honestly
 * as "near <name>" rather than claiming an exact match; outside `NEAREST_PLACE_RADIUS_KM` nothing is
 * named and the caller falls back to coordinates, since inventing a place that far off would mislead. */
export function nearestNamedPlace(pos: LatLng, scenario: Pick<ScenarioData, 'settlements' | 'infraPoints'>): string | null {
  let bestName: string | null = null;
  let bestKm = NEAREST_PLACE_RADIUS_KM;
  for (const s of scenario.settlements) {
    const d = haversineKm(pos, s.pos);
    if (d < bestKm) { bestKm = d; bestName = s.name; }
  }
  for (const p of scenario.infraPoints) {
    const d = haversineKm(pos, p.pos);
    if (d < bestKm) { bestKm = d; bestName = p.name; }
  }
  return bestName;
}

/** Bearing in degrees (0 = north, clockwise) from `a` to `b` — used to rotate the marker icon so it
 * visibly points the way it's travelling. */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const [lat1, lng1] = a;
  const [lat2, lng2] = b;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/** Remaining ETA, a cosmetic estimate from this asset's remaining fraction of its own fixed route and
 * an assumed speed for its kind — not derived from the real engine tick rate. */
export function etaLabel(kind: MoverKind, remainingKm: number): string {
  const hrs = remainingKm / MOVER_SPEED_KMH[kind];
  if (hrs < 1) return `ETA ${Math.max(1, Math.round(hrs * 60))}m`;
  return `ETA ${hrs.toFixed(1)}h`;
}

/** A "vehicle" mover whose name says "ambulance" gets the same badge with a small white cross
 * overlay instead of a second data kind — distinguishes trucks from ambulances visually without a
 * schema change. */
export function isAmbulanceName(name: string): boolean {
  return /ambulance/i.test(name);
}

export function moverIcon(
  kind: MoverKind, color: string, headingDeg: number, selected: boolean, opts: { stalled?: boolean; ambulance?: boolean } = {},
): L.DivIcon {
  const size = selected ? 34 : 28;
  const badgeColor = opts.ambulance ? '#C0392B' : color;
  const html = `
    <div class="mover-icon-badge ${opts.stalled ? 'is-stalled' : ''}" style="width:${size}px;height:${size}px;background:${badgeColor};${selected ? 'box-shadow:0 0 0 3px rgba(255,255,255,0.55),0 0 0 6px ' + badgeColor + '66;' : ''}">
      <span class="mover-icon-glyph">${opts.ambulance ? '\u{1F691}' : MOVER_SYMBOL[kind]}</span>
      <span class="mover-icon-heading" style="transform:translate(-50%,-50%) rotate(${headingDeg}deg);border-bottom-color:${badgeColor};"></span>
    </div>`;
  return L.divIcon({ html, className: 'mover-icon', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}
