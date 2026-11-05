import { useEffect, type ReactNode } from 'react';
import { MapContainer, TileLayer, ZoomControl, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { LatLng } from '@shared';
import { useStore } from '../../store/uiStore';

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

export function MapPanel({
  center, zoom, height = 540, titleText, legend, controls, children,
}: {
  center: LatLng; zoom: number; height?: number; titleText?: string; legend?: ReactNode; controls?: ReactNode; children?: ReactNode;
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
        <MapContainer key={hazardMode} center={center as any} zoom={zoom} style={{ height: '100%', width: '100%' }} zoomControl={false} scrollWheelZoom={true}>
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; OpenStreetMap contributors'
          />
          <ZoomControl position="bottomright" />
          <MapRecenter center={center} zoom={zoom} />
          {children}
        </MapContainer>
        {titleText && (
          <div className="map-title">
            <div className="map-title-name">{titleText}</div>
          </div>
        )}
        {controls && <div className="map-controls map-layers">{controls}</div>}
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

