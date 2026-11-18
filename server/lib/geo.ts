/** Geographic helpers. Positions are plain `lat` / `lng` fields on the in-memory rows. */

export type LatLng = [number, number];

export function rowToLatLng(row: { lat: number | string; lng: number | string }): LatLng {
  return [Number(row.lat), Number(row.lng)];
}
