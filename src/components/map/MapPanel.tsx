import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MapContainer, TileLayer, ZoomControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Maximize } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import type { LatLng } from '@shared';
import { useStore } from '../../store/uiStore';

/**
 * Esri's free, no-API-key basemap services — English place-name labels everywhere, including India
 * (verified directly against tiles over Delhi/Haryana: "Panipat", "Rohtak", "Gurgaon", never local
 * script). CARTO's basemaps.cartocdn.com now requires an API key even for the free styles (confirmed:
 * every tile there comes back as a tiny "API key required" placeholder), so this uses Esri's World
 * Street Map for light theme, and Esri's Dark Gray Canvas — a base layer plus a separate transparent
 * labels/boundaries "reference" layer on top — for dark theme, which is a basemap purpose-built for a
 * dark UI instead of a light tile crudely inverted (see README "Known simplifications").
 * `VITE_MAP_TILE_URL` still overrides the light-theme base layer, for a production tile provider.
 */
const ENV_TILE_URL = import.meta.env.VITE_MAP_TILE_URL as string | undefined;
const ESRI_STREET = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const ESRI_LIGHT_GRAY_BASE = 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const ESRI_LIGHT_GRAY_REFERENCE = 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
const ESRI_DARK_GRAY_BASE = 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const ESRI_DARK_GRAY_REFERENCE = 'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
const TILE_ATTRIBUTION = '&copy; <a href="https://www.esri.com">Esri</a> &mdash; Esri, HERE, Garmin, FAO, NOAA, USGS';
/** How many individual tile load failures before giving up on the calm Light Gray basemap for this
 * session and falling back to the busier (but reliable) World Street Map — a handful of edge-tile
 * 404s at a given zoom is normal and not worth abandoning the calmer basemap over. */
const LIGHT_GRAY_FAILURE_THRESHOLD = 6;

function BaseTileLayers({ theme }: { theme: string }) {
  const [lightGrayFailed, setLightGrayFailed] = useState(false);
  const failureCountRef = useRef(0);
  function handleLightGrayTileError() {
    failureCountRef.current += 1;
    if (failureCountRef.current > LIGHT_GRAY_FAILURE_THRESHOLD) setLightGrayFailed(true);
  }

  if (theme === 'light') {
    if (ENV_TILE_URL) return <TileLayer url={ENV_TILE_URL} attribution={TILE_ATTRIBUTION} />;
    // A calm, light-gray basemap (markers/layers read clearly against it) with correct Esri
    // attribution, falling back to the busier but reliable World Street Map if enough tiles fail.
    if (lightGrayFailed) return <TileLayer url={ESRI_STREET} attribution={TILE_ATTRIBUTION} />;
    return (
      <>
        <TileLayer url={ESRI_LIGHT_GRAY_BASE} attribution={TILE_ATTRIBUTION} eventHandlers={{ tileerror: handleLightGrayTileError }} />
        <TileLayer url={ESRI_LIGHT_GRAY_REFERENCE} />
      </>
    );
  }
  return (
    <>
      <TileLayer url={ESRI_DARK_GRAY_BASE} attribution={TILE_ATTRIBUTION} />
      <TileLayer url={ESRI_DARK_GRAY_REFERENCE} />
    </>
  );
}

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
  center, zoom, bounds, minZoom, fitTargets, mapKey, height = 540, titleText, legend, controls, overlay, children,
}: {
  center: LatLng; zoom: number; bounds?: [LatLng, LatLng]; minZoom?: number;
  /** Positions of the markers this map should open framed around (within `bounds`) — see `useFitAll`. */
  fitTargets?: LatLng[];
  /** Overrides the remount key below (defaults to the current hazard) — set this when a single page
   * swaps between genuinely different map contents (e.g. the India overview vs. a per-hazard state
   * view) so each gets a clean Leaflet remount instead of reusing the other's container. */
  mapKey?: string;
  height?: number; titleText?: string; legend?: ReactNode; controls?: ReactNode; overlay?: ReactNode; children?: ReactNode;
}) {
  const hazardMode = useStore((s) => s.hazardMode);
  const theme = useStore((s) => s.theme);
  return (
    <div className="map-wrap" style={{ height }}>
      <div className="map-shell">
        {/*
          Keyed on hazardMode (or `mapKey`): when the scenario query re-suspends on a hazard
          switch, React can replay this subtree's layout effects on the same
          DOM node (Suspense "reappear" semantics) instead of a clean unmount,
          which makes Leaflet throw "Map container is already initialized" on
          the second MapContainer it finds attached to that node. Forcing a
          fresh key per hazard guarantees a real unmount/remount instead.
        */}
        <MapContainer
          key={mapKey ?? hazardMode} center={center as any} zoom={zoom} minZoom={minZoom} style={{ height: '100%', width: '100%' }}
          zoomControl={false} scrollWheelZoom={true}
          maxBounds={bounds as any} maxBoundsViscosity={bounds ? 1.0 : undefined}
        >
          <BaseTileLayers theme={theme} />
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

