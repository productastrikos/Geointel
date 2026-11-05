import { useEffect, useState } from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import type { LatLng } from '@shared';

function interpolate(path: LatLng[], t: number): LatLng {
  if (path.length === 1) return path[0];
  const total = path.length - 1;
  const pos = t * total;
  const i = Math.min(total - 1, Math.floor(pos));
  const frac = pos - i;
  const [lat1, lng1] = path[i];
  const [lat2, lng2] = path[i + 1];
  return [lat1 + (lat2 - lat1) * frac, lng1 + (lng2 - lng1) * frac];
}

export function MovingMarker({ path, name, color, livePos }: { path: LatLng[]; name: string; color: string; livePos?: LatLng }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    // Once the live backend has reported a real position for this asset, stop
    // the local looping animation and let server broadcasts drive it instead.
    if (livePos) return;
    let raf: number;
    let dir = 1;
    const tick = () => {
      setT((prev) => {
        let next = prev + dir * 0.004;
        if (next >= 1) { next = 1; dir = -1; }
        if (next <= 0) { next = 0; dir = 1; }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [livePos]);

  const pos = livePos ?? interpolate(path, t);

  return (
    <CircleMarker center={pos as any} radius={6} pathOptions={{ color, fillColor: color, fillOpacity: 0.9, weight: 2 }}>
      <Tooltip>{name}</Tooltip>
    </CircleMarker>
  );
}
