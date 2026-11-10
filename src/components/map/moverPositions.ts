import type { LatLng } from '@shared';

/** Plain mutable registry of each moving asset's latest rendered position, written every animation
 * frame by `MovingMarker` and polled by `FollowController` — avoids re-rendering the whole map subtree
 * on every frame just to let "Follow" track a selected asset. */
const registry: Record<string, LatLng> = {};

export function setMoverPos(id: string, pos: LatLng): void {
  registry[id] = pos;
}

export function getMoverPos(id: string): LatLng | undefined {
  return registry[id];
}
