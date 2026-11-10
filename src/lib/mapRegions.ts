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

const GUJARAT: MapRegion = {
  bounds: [[19.8, 68.0], [24.4, 72.3]],
  minZoom: 7,
};

const MAP_REGION_BY_HAZARD: Record<HazardMode, MapRegion> = {
  flood: ARUNACHAL_PRADESH,
  landslide: ARUNACHAL_PRADESH,
  seismic: ARUNACHAL_PRADESH,
  cyclone: GUJARAT,
};

export function getMapRegion(hazard: HazardMode): MapRegion {
  return MAP_REGION_BY_HAZARD[hazard];
}
