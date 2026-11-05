import { Prisma } from '@prisma/client';

/**
 * Every table with a `pos` / `center` column stores it as a PostGIS
 * `geometry(Point,4326)` (added via raw SQL in the first migration, since
 * Prisma's schema.prisma only declares these as comments — `Unsupported(...)`
 * fields are excluded from the generated client). All reads/writes of those
 * columns go through these helpers and `$queryRaw` / `$executeRaw`.
 */

export type LatLng = [number, number];

/** SQL expression that builds a geometry(Point,4326) from (lat, lng). */
export function pointSql(lat: number, lng: number) {
  return Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;
}

/** Fragment to add to a SELECT list to pull a geometry column back out as lat/lng. */
export function latLngSelect(column: string, alias = '') {
  const suffix = alias ? `_${alias}` : '';
  return Prisma.sql`ST_Y(${Prisma.raw(column)}) as "lat${Prisma.raw(suffix)}", ST_X(${Prisma.raw(column)}) as "lng${Prisma.raw(suffix)}"`;
}

export function rowToLatLng(row: { lat: number | string; lng: number | string }): LatLng {
  return [Number(row.lat), Number(row.lng)];
}

/** Haversine-based nearest-N query helper (meters), used by the plan builder. */
export function nearestOrderBySql(column: string, lat: number, lng: number) {
  return Prisma.sql`${Prisma.raw(column)} <-> ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;
}

export function distanceMetersSql(column: string, lat: number, lng: number) {
  return Prisma.sql`ST_Distance(${Prisma.raw(column)}::geography, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography)`;
}
