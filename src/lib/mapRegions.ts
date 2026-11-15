import type { HazardMode, LatLng } from '@shared';

/**
 * Fixed pan/zoom envelope per hazard's real-world region — purely a map-readability concern (keep the
 * user looking at Arunachal Pradesh or Gujarat, never Tibet or Myanmar), independent of simulation
 * data, so it needs no server/schema change. `bounds` is [southwest, northeast].
 */
export interface MapRegion {
  bounds: [LatLng, LatLng];
  minZoom: number;
}

const ARUNACHAL_PRADESH: MapRegion = {
  bounds: [[26.5, 91.2], [29.3, 96.9]],
  minZoom: 7,
};

// This scenario's own data (districts/villages/ports/fishing fleet — see server/seed/fixtures/
// cyclone.ts) is entirely Saurashtra & Kutch coastal: Kutch, Devbhumi Dwarka, Jamnagar, Porbandar,
// Gir Somnath, Junagadh, Amreli, Diu, Morbi, Rajkot. The old bounds spanned the whole state of
// Gujarat up past Ahmedabad and down toward the Maharashtra border, so panning/zooming out drifted
// onto areas this scenario has no data for at all (brief §7: default extent must be the hazard's
// actual area of operations, not the whole state).
const SAURASHTRA_KUTCH: MapRegion = {
  bounds: [[20.0, 68.3], [23.8, 71.8]],
  minZoom: 8,
};

const MAP_REGION_BY_HAZARD: Record<HazardMode, MapRegion> = {
  flood: ARUNACHAL_PRADESH,
  landslide: ARUNACHAL_PRADESH,
  seismic: ARUNACHAL_PRADESH,
  cyclone: SAURASHTRA_KUTCH,
};

export function getMapRegion(hazard: HazardMode): MapRegion {
  return MAP_REGION_BY_HAZARD[hazard];
}
