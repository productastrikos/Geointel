import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import { getMoverPos } from './moverPositions';

/** Pans the map to track a selected moving asset while "Follow" is on — reads the shared position
 * registry each frame rather than lifting live position state into this subtree. */
export function FollowController({ followId }: { followId: string | null }) {
  const map = useMap();
  const rafRef = useRef<number>();

  useEffect(() => {
    if (!followId) return;
    let last = 0;
    const step = (ts: number) => {
      if (ts - last > 250) {
        last = ts;
        const pos = getMoverPos(followId);
        if (pos) map.panTo(pos as any, { animate: true, duration: 0.3 });
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [followId, map]);

  return null;
}
