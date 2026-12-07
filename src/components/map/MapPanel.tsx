import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MapContainer, TileLayer, ZoomControl, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Maximize } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import type { LatLng } from '@shared';
import { useStore } from '../../store/uiStore';
import { SourcePopover } from '../ui/SourcePopover';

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
// Clean grey "Streets" basemap: Esri's Light Gray Canvas (Dark Gray Canvas in dark theme) — a muted base plus a separate
// labels layer, so place names are English while the map stays calm and the markers stand out.
const ESRI_LIGHT = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const ESRI_DARK = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const ESRI_DARK_LABELS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}';
const ESRI_IMAGERY = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_IMAGERY_LABELS = 'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const ESRI_TERRAIN = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}';
const TILE_ATTRIBUTION = '&copy; <a href="https://www.esri.com">Esri</a> &mdash; Esri, HERE, Garmin, FAO, NOAA, USGS';
/** How many individual tile load failures before giving up on the current basemap for this session
 * and falling back to Terrain — a handful of edge-tile 404s at a given zoom is normal and not worth
 * abandoning the chosen basemap over. */
const TILE_FAILURE_THRESHOLD = 6;
/** Esri's documented real level-of-detail ceiling per service (ArcGIS Online basemap LOD tables).
 * Street/Imagery resolve fine detail up to z19 almost everywhere; World_Terrain_Base only ever
 * publishes tiles up to z13. Zooming past a layer's own native max without telling Leaflet about it
 * makes the browser request tiles the service has never rendered for that area — for a sparsely
 * mapped region like rural Arunachal Pradesh, Esri answers those requests with a 200 OK empty/blank
 * tile rather than a 404, so the `tileerror` listener below never fires and the repeated-failure
 * fallback never kicks in; the map just goes visibly blank past that zoom. Setting `maxNativeZoom`
 * (paired with `MapContainer`'s own `maxZoom`) tells Leaflet to keep serving the last real tile,
 * upscaled, for any zoom beyond it — the standard Leaflet fix, and the only way to guarantee no
 * basemap ever shows empty tiles at high zoom. */
const STREET_MAX_NATIVE_ZOOM = 16; // Esri's grey canvas is published to z16; Leaflet upscales beyond that
const IMAGERY_MAX_NATIVE_ZOOM = 19;
// World_Terrain_Base is documented to z13 but, over rural north-east India, serves its grey "Map data not yet
// available" placeholder from z10 up (checked against live tiles) — so stop at z9 and let Leaflet upscale.
const TERRAIN_MAX_NATIVE_ZOOM = 9;
// Place-name layers keep real data to z19, so they are NOT capped to the terrain's z9.
const PLACES_MAX_NATIVE_ZOOM = 19;
/** The zoom level every map is allowed to reach regardless of basemap — Leaflet upscales whichever
 * layer's native tiles stop short of this instead of requesting tiles that don't exist. */
const MAP_MAX_ZOOM = 19;

export type MapBasemap = 'satellite' | 'terrain' | 'streets';
const BASEMAP_LABEL: Record<MapBasemap, string> = { satellite: 'Satellite', terrain: 'Terrain', streets: 'Streets' };
// v2: an earlier build saved "streets" for everyone; a new key lets the Satellite default apply once, then remembers each choice again.
const BASEMAP_STORAGE_KEY = 'astrikos-map-basemap-v2';

function isMapBasemap(v: string | null): v is MapBasemap {
  return v === 'satellite' || v === 'terrain' || v === 'streets';
}

/** Remembers the viewer's basemap choice (brief: "Remember the choice") in localStorage, scoped to
 * this browser only — same convention `uiStore.ts` uses for the hazard-mode choice. */
function useMapBasemap(defaultBasemap: MapBasemap): readonly [MapBasemap, (b: MapBasemap) => void] {
  const [basemap, setBasemapState] = useState<MapBasemap>(() => {
    try {
      const saved = localStorage.getItem(BASEMAP_STORAGE_KEY);
      if (isMapBasemap(saved)) return saved;
    } catch { /* ignore */ }
    return defaultBasemap;
  });
  function setBasemap(next: MapBasemap) {
    setBasemapState(next);
    try { localStorage.setItem(BASEMAP_STORAGE_KEY, next); } catch { /* ignore */ }
  }
  return [basemap, setBasemap] as const;
}

function BaseTileLayers({ basemap, onRepeatedFailure }: { basemap: MapBasemap; onRepeatedFailure: () => void }) {
  const dark = useStore((s) => s.theme) === 'dark';
  const failureCountRef = useRef(0);
  function handleTileError() {
    failureCountRef.current += 1;
    if (failureCountRef.current > TILE_FAILURE_THRESHOLD) onRepeatedFailure();
  }

  if (basemap === 'satellite') {
    return (
      <>
        <TileLayer url={ESRI_IMAGERY} attribution={TILE_ATTRIBUTION} maxNativeZoom={IMAGERY_MAX_NATIVE_ZOOM} eventHandlers={{ tileerror: handleTileError }} />
        <TileLayer url={ESRI_IMAGERY_LABELS} maxNativeZoom={PLACES_MAX_NATIVE_ZOOM} />
      </>
    );
  }
  if (basemap === 'terrain') {
    return (
      <>
        <TileLayer url={ESRI_TERRAIN} attribution={TILE_ATTRIBUTION} maxNativeZoom={TERRAIN_MAX_NATIVE_ZOOM} eventHandlers={{ tileerror: handleTileError }} />
        {/* States, districts, cities and towns (Esri "Boundaries and Places") at every zoom — the terrain's own overlay stops at z9. */}
        <TileLayer url={ESRI_IMAGERY_LABELS} maxNativeZoom={PLACES_MAX_NATIVE_ZOOM} />
      </>
    );
  }
  return (
    <>
      <TileLayer key={dark ? 'dark' : 'light'} url={ENV_TILE_URL ?? (dark ? ESRI_DARK : ESRI_LIGHT)} attribution={TILE_ATTRIBUTION} maxNativeZoom={STREET_MAX_NATIVE_ZOOM} eventHandlers={{ tileerror: handleTileError }} />
      {/* Light theme uses Esri's "Boundaries and Places" (state/district boundaries + state, district, city, town names, far denser than the grey canvas's own sparse labels). */}
      {!ENV_TILE_URL && (dark
        ? <TileLayer key="dark-l" url={ESRI_DARK_LABELS} maxNativeZoom={STREET_MAX_NATIVE_ZOOM} />
        : <TileLayer key="light-l" url={ESRI_IMAGERY_LABELS} maxNativeZoom={PLACES_MAX_NATIVE_ZOOM} />)}
    </>
  );
}

/** The on-map Satellite / Terrain / Streets switcher — every map gets one (brief §Stage 2). */
export function BasemapSwitcher({ basemap, onChange }: { basemap: MapBasemap; onChange: (b: MapBasemap) => void }) {
  return (
    <div className="map-basemap-switcher" role="group" aria-label="Basemap">
      {(['satellite', 'terrain', 'streets'] as const).map((b) => (
        <button
          key={b} type="button" className={`map-basemap-btn ${basemap === b ? 'is-active' : ''}`}
          aria-pressed={basemap === b} onClick={() => onChange(b)}
        >
          {BASEMAP_LABEL[b]}
        </button>
      ))}
    </div>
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

/** "Reset view" + per-hazard quick-zoom buttons to a named place (brief A2 §8) — rendered inside
 * `MapContainer`'s own children (like `FitAllButton`) so it can call `useMap()` directly rather than
 * needing the parent to hold a Leaflet map ref. */
export function QuickZoomBar({ resetTo, buttons }: {
  resetTo: { center: LatLng; zoom: number };
  buttons: { label: string; pos: LatLng; zoom: number }[];
}) {
  const map = useMap();
  return (
    <div className="map-quickzoom-bar">
      <button type="button" className="map-quickzoom-btn" onClick={() => map.setView(resetTo.center as any, resetTo.zoom)}>
        Reset view
      </button>
      {buttons.map((b) => (
        <button key={b.label} type="button" className="map-quickzoom-btn" onClick={() => map.setView(b.pos as any, b.zoom)}>
          {b.label}
        </button>
      ))}
    </div>
  );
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
  center, zoom, bounds, minZoom, fitTargets, mapKey, height = 540, titleText, legend, controls, overlay, children, defaultBasemap = 'streets',
}: {
  center: LatLng; zoom: number; bounds?: [LatLng, LatLng]; minZoom?: number;
  /** Positions of the markers this map should open framed around (within `bounds`) — see `useFitAll`. */
  fitTargets?: LatLng[];
  /** Overrides the remount key below (defaults to the current hazard) — set this when a single page
   * swaps between genuinely different map contents (e.g. the India overview vs. a per-hazard state
   * view) so each gets a clean Leaflet remount instead of reusing the other's container. */
  mapKey?: string;
  height?: number; titleText?: string; legend?: ReactNode; controls?: ReactNode; overlay?: ReactNode; children?: ReactNode;
  /** This map's own starting basemap before any saved viewer choice is read — Situational Awareness
   * passes 'satellite' (brief: "Default the Situational Awareness map to Satellite"), every other
   * map keeps the previous calm default. */
  defaultBasemap?: MapBasemap;
}) {
  const hazardMode = useStore((s) => s.hazardMode);
  const [basemap, setBasemap] = useMapBasemap(defaultBasemap);
  const handleRepeatedFailure = () => { if (basemap !== 'terrain') setBasemap('terrain'); };
  return (
    <div className={`map-wrap${basemap === 'satellite' ? ' map-sat' : ''}`} style={{ height }}>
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
          key={mapKey ?? hazardMode} center={center as any} zoom={zoom} minZoom={minZoom} maxZoom={MAP_MAX_ZOOM} style={{ height: '100%', width: '100%' }}
          zoomControl={false}
          /* The page scrolls over the map and the map never moves on its own: zoom only with the + / − buttons. */
          scrollWheelZoom={false} doubleClickZoom={false} boxZoom={false} touchZoom={false} keyboard={false}
          maxBounds={bounds as any} maxBoundsViscosity={bounds ? 1.0 : undefined}
        >
          <BaseTileLayers basemap={basemap} onRepeatedFailure={handleRepeatedFailure} />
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
        <div className="map-basemap-switcher-wrap">
          <BasemapSwitcher basemap={basemap} onChange={setBasemap} />
        </div>
        {controls && <div className="map-controls map-layers">{controls}</div>}
        {overlay}
        {legend && (
          <details className="map-legend-overlay">
            <summary className="map-legend-toggle">Legend</summary>
            <div className="map-legend-body">{legend}</div>
          </details>
        )}
      </div>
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

export function LayerToggle({
  checked, onChange, label, sourceNames,
}: { checked: boolean; onChange: (v: boolean) => void; label: string; sourceNames?: string[] }) {
  return (
    <span className="map-checkbox-row">
      <label className="map-checkbox">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {label}
      </label>
      {sourceNames && <SourcePopover sourceNames={sourceNames} label={label} />}
    </span>
  );
}

