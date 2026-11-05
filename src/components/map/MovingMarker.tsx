import { useEffect, useState } from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { interpolatePath } from '@simulation';
import { useAnimatedPosition } from '../../hooks/useAnimatedPosition';
import type { LatLng } from '@shared';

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

  const rawPos = livePos ?? interpolatePath(path, t);
  // Each tick reports one discrete position — ease toward it instead of snapping, so the marker glides.
  const pos = useAnimatedPosition(rawPos, livePos ? 900 : 60);

  return (
    <CircleMarker center={pos as any} radius={6} pathOptions={{ color, fillColor: color, fillOpacity: 0.9, weight: 2 }}>
      <Tooltip>{name}</Tooltip>
    </CircleMarker>
  );
}
