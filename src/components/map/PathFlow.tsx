import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { LatLng } from '@shared';

/**
 * Small markers travelling along a path, to show direction of movement: green chevrons on an evacuation
 * route, or a dot following a team's line to its incident. Driven imperatively (requestAnimationFrame
 * moving real Leaflet markers), so it costs React nothing per frame and cleans itself up on unmount.
 */
export function PathFlow({ path, kind, color, count = 3, periodSec = 9, size = 18 }: {
  path: LatLng[]; kind: 'chevron' | 'dot'; color: string; count?: number; periodSec?: number; size?: number;
}) {
  const map = useMap();
  const pathKey = path.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(';');

  useEffect(() => {
    if (path.length < 2) return;
    const seg: number[] = [];
    let total = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const dx = (path[i + 1][1] - path[i][1]) * Math.cos((path[i][0] * Math.PI) / 180);
      const dy = path[i + 1][0] - path[i][0];
      const d = Math.hypot(dx, dy);
      seg.push(d);
      total += d;
    }
    if (total === 0) return;

    const html = kind === 'chevron'
      ? `<div class="flow-chevron"><svg viewBox="0 0 24 24" width="${size}" height="${size}"><path d="M7 4l9 8-9 8" fill="none" stroke="${color}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`
      : `<div class="flow-dot" style="width:${size}px;height:${size}px;background:${color};box-shadow:0 0 8px ${color}"></div>`;
    const markers = Array.from({ length: count }, () =>
      L.marker(path[0] as any, {
        icon: L.divIcon({ className: 'flow-icon', html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }),
        interactive: false, keyboard: false, zIndexOffset: 500,
      }).addTo(map));

    let raf = 0;
    const start = performance.now();
    const frame = (now: number) => {
      const base = (now - start) / 1000 / periodSec;
      markers.forEach((m, k) => {
        const t = (base + k / count) % 1;
        let remaining = t * total;
        let i = 0;
        while (i < seg.length - 1 && remaining > seg[i]) { remaining -= seg[i]; i++; }
        const f = seg[i] > 0 ? Math.min(1, remaining / seg[i]) : 0;
        const a = path[i];
        const b = path[i + 1];
        m.setLatLng([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
        if (kind === 'chevron') {
          const pa = map.latLngToLayerPoint(a as any);
          const pb = map.latLngToLayerPoint(b as any);
          const el = m.getElement()?.firstElementChild as HTMLElement | null;
          if (el) el.style.transform = `rotate(${(Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180) / Math.PI}deg)`;
        }
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); markers.forEach((m) => m.remove()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, pathKey, kind, color, count, periodSec, size]);

  return null;
}
