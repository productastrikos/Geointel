import { useEffect, useRef, type ReactNode } from 'react';
import { MapContainer, TileLayer, ZoomControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Maximize } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import type { LatLng } from '@shared';
import { useStore } from '../../store/uiStore';

/** English-labelled tile style via env var; default public OSM tiles show local-language place names
 * (see README "Known simplifications"). */
const TILE_URL = (import.meta.env.VITE_MAP_TILE_URL as string | undefined) ?? 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

function MapRecenter({ center, zoom }: { center: LatLng; zoom: number }) {
  const map = useMap();
  const [lat, lng] = center;
  // Depend on the lat/lng primitives, not the `center` tuple reference, so this
  // only re-centres when the coordinates actually change, not on every refetch.
  useEffect(() => {
    map.setView([lat, lng], zoom);
  }, [map, lat, lng, zoom]);
  return null;
}

/** Frames the view to every currently-visible asset/incident marker, within the region's own
 * `maxBounds`, instead of leaving the user on the scenario's fixed centre/zoom — runs once per map
 * instance (i.e. on open / hazard switch, since `MapContainer` remounts on hazard change) and again on
 * demand via the "Fit all" button below. Reads the latest targets through a ref so a tick-to-tick
 * position wobble never re-triggers an automatic re-fit, only the deliberate triggers do. */
function useFitAll(targets: LatLng[]) {
  const map = useMap();
  const targetsRef = useRef(targets);
  targetsRef.current = targets;
  const fitNow = () => {
    const pts = targetsRef.current;
    if (pts.length === 0) return;
    map.fitBounds(L.latLngBounds(pts as any), { padding: [36, 36] });
  };
  useEffect(() => {
    fitNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  return fitNow;
}

function FitAllButton({ targets }: { targets: LatLng[] }) {
  const fitNow = useFitAll(targets);
  if (targets.length === 0) return null;
  return (
    <button type="button" className="map-fit-all-btn" title="Fit all markers" aria-label="Fit all markers" onClick={fitNow}>
      <Maximize size={14} />
    </button>
  );
}

export function MapPanel({
  center, zoom, bounds, minZoom, fitTargets, height = 540, titleText, legend, controls, overlay, children,
}: {
  center: LatLng; zoom: number; bounds?: [LatLng, LatLng]; minZoom?: number;
  /** Positions of the markers this map should open framed around (within `bounds`) — see `useFitAll`. */
  fitTargets?: LatLng[];
  height?: number; titleText?: string; legend?: ReactNode; controls?: ReactNode; overlay?: ReactNode; children?: ReactNode;
}) {
  const hazardMode = useStore((s) => s.hazardMode);
  return (
    <div className="map-wrap" style={{ height }}>
      <div className="map-shell">
        {/*
          Keyed on hazardMode: when the scenario query re-suspends on a hazard
          switch, React can replay this subtree's layout effects on the same
          DOM node (Suspense "reappear" semantics) instead of a clean unmount,
          which makes Leaflet throw "Map container is already initialized" on
          the second MapContainer it finds attached to that node. Forcing a
          fresh key per hazard guarantees a real unmount/remount instead.
        */}
        <MapContainer
          key={hazardMode} center={center as any} zoom={zoom} minZoom={minZoom} style={{ height: '100%', width: '100%' }}
          zoomControl={false} scrollWheelZoom={true}
          maxBounds={bounds as any} maxBoundsViscosity={bounds ? 1.0 : undefined}
        >
          <TileLayer url={TILE_URL} attribution='&copy; OpenStreetMap contributors' />
          <ZoomControl position="bottomright" />
          <MapRecenter center={center} zoom={zoom} />
          {fitTargets && <FitAllButton targets={fitTargets} />}
          {children}
        </MapContainer>
        {titleText && (
          <div className="map-title">
            <div className="map-title-name">{titleText}</div>
          </div>
        )}
        {controls && <div className="map-controls map-layers">{controls}</div>}
        {overlay}
      </div>
      {legend && <div className="map-legend-strip">{legend}</div>}
    </div>
  );
}

export function LegendRow({ color, label, shape = 'dot' }: { color: string; label: string; shape?: 'dot' | 'line' | 'dashed' | 'ring' }) {
  return (
    <span className="lg-row">
      {shape === 'dot' && <span className="lg-dot" style={{ background: color }} />}
      {shape === 'line' && <span className="lg-line" style={{ background: color }} />}
      {shape === 'dashed' && <span className="lg-line dashed" style={{ borderColor: color }} />}
      {shape === 'ring' && <span className="lg-ring" style={{ borderColor: color }} />}
      {label}
    </span>
  );
}

export function LayerToggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="map-checkbox">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

