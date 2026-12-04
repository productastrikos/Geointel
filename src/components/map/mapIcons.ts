import L from 'leaflet';

/** Emergency icon markers (inline SVG — no image files, so nothing can 404). 28px for primary markers,
 * 20px for secondary ones; `critical` adds the blinking ring. */
export type MapIconKind =
  | 'incident' | 'hospital' | 'shelter' | 'ndrf' | 'blockedRoad' | 'truck' | 'evac' | 'cutoff' | 'warning';

interface Glyph { bg: string; border: string; svg: string }

const GLYPHS: Record<MapIconKind, Glyph> = {
  // Person silhouette inside a red ring.
  incident: { bg: '#ffffff', border: '#dc2626', svg: '<circle cx="12" cy="8" r="3.7" fill="#b91c1c"/><path d="M5 20.5c0-4 3-6.6 7-6.6s7 2.6 7 6.6z" fill="#b91c1c"/>' },
  // White cross on red.
  hospital: { bg: '#dc2626', border: '#ffffff', svg: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" fill="#fff"/>' },
  // Tent outline on green.
  shelter: { bg: '#16a34a', border: '#ffffff', svg: '<path d="M12 4.5L3.5 19h17z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M10 19l2-5 2 5z" fill="#fff"/>' },
  // Shield with a star on blue.
  ndrf: { bg: '#2563eb', border: '#ffffff', svg: '<path d="M12 3l7 3v5.2c0 4.4-3 7.8-7 9.8-4-2-7-5.4-7-9.8V6z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 8.2l1.1 2.3 2.5.3-1.8 1.7.5 2.5-2.3-1.3-2.3 1.3.5-2.5-1.8-1.7 2.5-.3z" fill="#fff"/>' },
  // Road symbol with a red X over it.
  blockedRoad: { bg: '#ffffff', border: '#dc2626', svg: '<path d="M8 21L10 3h4l2 18z" fill="#6b7280"/><path d="M12 6v2.6M12 11.4V14M12 16.8v2" stroke="#fff" stroke-width="1.4"/><path d="M5 5l14 14M19 5L5 19" stroke="#dc2626" stroke-width="3.2" stroke-linecap="round"/>' },
  // Truck on amber.
  truck: { bg: '#f59e0b', border: '#ffffff', svg: '<path d="M2.5 7h10.5v9.5H2.5zM13 10h4.2l3.3 3.2v3.3H13z" fill="#fff"/><circle cx="7" cy="17.6" r="2.1" fill="#f59e0b" stroke="#fff" stroke-width="1.5"/><circle cx="16.6" cy="17.6" r="2.1" fill="#f59e0b" stroke="#fff" stroke-width="1.5"/>' },
  // Green arrow pointing outward.
  evac: { bg: '#16a34a', border: '#ffffff', svg: '<path d="M7 17L17 7M9 7h8v8" fill="none" stroke="#fff" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>' },
  // House with a broken line through it.
  cutoff: { bg: '#ea580c', border: '#ffffff', svg: '<path d="M3.5 12L12 4.5l8.5 7.5h-2.4v7.5H5.9V12z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M5 7.5l5 4-3.5 3 5.5 5" fill="none" stroke="#fde047" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' },
  // Orange warning triangle (damaged bridge / airstrip / port).
  warning: { bg: 'transparent', border: 'transparent', svg: '<path d="M12 2.6L22 20.4H2z" fill="#f97316" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 9v5.2" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/><circle cx="12" cy="17.3" r="1.25" fill="#fff"/>' },
};

const cache = new Map<string, L.DivIcon>();

/** Leaflet icon for one emergency marker. Cached per kind/size/critical, so re-renders reuse the same icon. */
export function mapIcon(kind: MapIconKind, opts: { size?: number; critical?: boolean } = {}): L.DivIcon {
  const size = opts.size ?? 28;
  const critical = !!opts.critical;
  const key = `${kind}:${size}:${critical}`;
  let icon = cache.get(key);
  if (!icon) {
    const g = GLYPHS[kind];
    const ring = kind === 'incident' ? 3 : 2;
    const style = kind === 'warning' ? '' : `background:${g.bg};border:${ring}px solid ${g.border};`;
    icon = L.divIcon({
      className: 'mi-wrap',
      html: `<div class="mi mi-${kind}${critical ? ' mi-critical' : ''}" style="width:${size}px;height:${size}px;${style}"><svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">${g.svg}</svg></div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    cache.set(key, icon);
  }
  return icon;
}
