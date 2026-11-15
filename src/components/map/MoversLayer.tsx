import { useEffect, useRef, useState } from 'react';
import { Marker, Polyline, Tooltip, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import type { LatLng, MovingAsset } from '@shared';
import { bearingDeg, moverIcon as moverVisualIcon, isAmbulanceName, moverStatusLine, type MoverKind } from './moverVisuals';

/** Below this zoom, nearby same-kind movers collapse into one count marker instead of a cluttered
 * pile of overlapping icons — expands back to individual markers once zoomed past it. */
const CLUSTER_ZOOM_THRESHOLD = 9;
/** Degrees per grid cell used to bucket movers for clustering while zoomed out — coarse on purpose. */
const CLUSTER_CELL_DEG = 0.5;

function useMapZoom(): number {
  const [zoom, setZoom] = useState<number>(0);
  const map = useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  useEffect(() => setZoom(map.getZoom()), [map]);
  return zoom;
}

function gridKey(pos: LatLng): string {
  return `${Math.round(pos[0] / CLUSTER_CELL_DEG)},${Math.round(pos[1] / CLUSTER_CELL_DEG)}`;
}

function moverIcon(m: MovingAsset, color: string, heading: number, selected: boolean): L.DivIcon {
  return moverVisualIcon(m.kind as MoverKind, color, heading, selected, {
    stalled: m.stalled, ambulance: m.kind === 'vehicle' && isAmbulanceName(m.name),
  });
}

const TRAIL_LENGTH = 6;

/** One mover's icon (rotated to its heading), short trail, and dashed line to its current
 * destination with a callsign/task/ETA label — everything driven by the live, server-computed
 * `MovingAsset` the engine streams every tick; this component only renders it. */
function MoverMarker({ mover, color, selected, onOpen }: { mover: MovingAsset; color: string; selected?: boolean; onOpen?: (id: string) => void }) {
  const trailRef = useRef<LatLng[]>([]);
  const prevPosRef = useRef<LatLng | undefined>(undefined);
  const pos = mover.pos;
  if (pos) {
    const prev = prevPosRef.current;
    if (!prev || prev[0] !== pos[0] || prev[1] !== pos[1]) {
      trailRef.current = [...trailRef.current, pos].slice(-TRAIL_LENGTH);
      prevPosRef.current = pos;
    }
  }
  if (!pos) return null;
  const heading = mover.destination ? bearingDeg(pos, mover.destination) : 0;

  return (
    <>
      {trailRef.current.length > 1 && (
        <Polyline positions={trailRef.current as any} pathOptions={{ color, weight: 2, opacity: 0.35 }} />
      )}
      {mover.destination && (
        <Polyline positions={[pos, mover.destination] as any} pathOptions={{ color, weight: 1.5, dashArray: '2 6', opacity: 0.55 }} />
      )}
      <Marker
        position={pos as any}
        icon={moverIcon(mover, color, heading, !!selected)}
        eventHandlers={onOpen ? { click: () => onOpen(mover.id) } : undefined}
      >
        <Tooltip direction="top" offset={[0, -10]}>
          <strong>{mover.name}</strong><br />
          {moverStatusLine(mover)}
        </Tooltip>
      </Marker>
    </>
  );
}

/**
 * Renders every live moving asset (helicopters, boats, trucks/ambulances, plus NDRF teams passed in
 * separately) with a distinct, heading-rotated icon, a short trail and a destination line — the one
 * place this app visualises the engine's own `movers` stream (brief: positions come from the engine
 * each tick, this component only draws what it's given, never animates on its own).
 */
export function MoversLayer({
  movers, colorFor, visibleKinds, selectedId, onOpen,
}: {
  movers: MovingAsset[];
  colorFor: (m: MovingAsset) => string;
  /** Only render movers whose kind is in this set — backs the layer panel's per-type toggles. */
  visibleKinds: Set<MovingAsset['kind']>;
  selectedId?: string | null;
  onOpen?: (id: string) => void;
}) {
  const map = useMapEvents({});
  const zoom = useMapZoom();
  const visible = movers.filter((m) => visibleKinds.has(m.kind) && m.pos);

  if (zoom >= CLUSTER_ZOOM_THRESHOLD) {
    return (
      <>
        {visible.map((m) => (
          <MoverMarker key={m.id} mover={m} color={colorFor(m)} selected={selectedId === m.id} onOpen={onOpen} />
        ))}
      </>
    );
  }

  // Zoomed out: collapse same-cell, same-kind movers into one count marker so the map doesn't turn
  // into an unreadable pile of overlapping icons — each cluster expands the map on click.
  const groups = new Map<string, MovingAsset[]>();
  for (const m of visible) {
    const key = `${m.kind}:${gridKey(m.pos as LatLng)}`;
    const group = groups.get(key) ?? [];
    group.push(m);
    groups.set(key, group);
  }

  return (
    <>
      {[...groups.values()].map((group) => {
        if (group.length === 1) return <MoverMarker key={group[0].id} mover={group[0]} color={colorFor(group[0])} selected={selectedId === group[0].id} onOpen={onOpen} />;
        const center = group[0].pos as LatLng;
        const icon = L.divIcon({
          className: 'mover-cluster-icon',
          html: `<div>${group.length}</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        return (
          <Marker
            key={`cluster:${group.map((m) => m.id).join(',')}`}
            position={center as any}
            icon={icon}
            eventHandlers={{ click: () => map.setView(center as any, zoom + 2) }}
          >
            <Tooltip direction="top" offset={[0, -10]}>{group.length} {group[0].kind}s — click to zoom in</Tooltip>
          </Marker>
        );
      })}
    </>
  );
}

/** Follow mode: re-centres the map on one mover's position every time it changes — a thin wrapper so
 * callers don't need their own `useMap`/`useEffect` plumbing for this one behaviour. Also auto-stops
 * following the moment the viewer drags the map themselves (brief §3) — a manual pan means they want
 * to look somewhere else, so the next tick's auto-recentre would otherwise immediately fight them. */
export function useFollowMover(map: L.Map | null, mover: MovingAsset | undefined, onUserDrag?: () => void) {
  useEffect(() => {
    if (!map || !mover?.pos) return;
    map.panTo(mover.pos as any, { animate: true, duration: 0.4 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, mover?.pos?.[0], mover?.pos?.[1]]);

  useEffect(() => {
    if (!map || !mover || !onUserDrag) return;
    map.on('dragstart', onUserDrag);
    return () => { map.off('dragstart', onUserDrag); };
  }, [map, mover, onUserDrag]);
}

const KIND_LABEL: Record<MovingAsset['kind'], string> = {
  helicopter: 'Helicopters', boat: 'Boats', vehicle: 'Vehicles', team: 'Ground teams',
};
const LAYER_KINDS: MovingAsset['kind'][] = ['helicopter', 'boat', 'vehicle', 'team'];

/**
 * The map's asset layer panel: a live count per asset type (including NDRF teams, tracked
 * separately from `movers`), a Follow toggle that keeps the map centred on one selected asset, and
 * per-type visibility checkboxes backing `MoversLayer`'s `visibleKinds` filter.
 */
export function AssetLayerPanel({
  movers, ndrfCount, visibleKinds, onToggleKind, followed, onStopFollow,
}: {
  movers: MovingAsset[];
  ndrfCount: number;
  visibleKinds: Set<MovingAsset['kind']>;
  onToggleKind: (k: MovingAsset['kind'], on: boolean) => void;
  followed?: MovingAsset;
  onStopFollow: () => void;
}) {
  const map = useMapEvents({});
  useFollowMover(map, followed, onStopFollow);

  const counts: Record<MovingAsset['kind'], number> = { helicopter: 0, boat: 0, vehicle: 0, team: 0 };
  for (const m of movers) counts[m.kind] += 1;

  return (
    <div className="map-float map-layers asset-layer-panel">
      <div className="asset-layer-head">Assets</div>
      {LAYER_KINDS.map((k) => (
        <label key={k} className="map-checkbox asset-layer-row">
          <span><input type="checkbox" checked={visibleKinds.has(k)} onChange={(e) => onToggleKind(k, e.target.checked)} /> {KIND_LABEL[k]}</span>
          <span className="asset-layer-count">{counts[k]}</span>
        </label>
      ))}
      <div className="asset-layer-row asset-layer-static">
        <span>NDRF teams</span>
        <span className="asset-layer-count">{ndrfCount}</span>
      </div>
      {followed && (
        <div className="asset-follow-active-row">
          <span className="asset-follow-active-label" title={`Following ${followed.name} · camera locked`}>
            Following {followed.name} · camera locked
          </span>
          <button type="button" className="app-ghost-btn btn-sm" onClick={onStopFollow}>Stop</button>
        </div>
      )}
    </div>
  );
}
