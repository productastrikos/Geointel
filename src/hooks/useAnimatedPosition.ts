import { useEffect, useRef, useState } from 'react';
import type { LatLng } from '@shared';

/** Eases a marker toward `target` over `durationMs` instead of snapping — the position analogue of `useAnimatedNumber`, for map markers fed one discrete position per tick. */
export function useAnimatedPosition(target: LatLng, durationMs = 900): LatLng {
  const [display, setDisplay] = useState<LatLng>(target);
  const rafRef = useRef<number>();

  useEffect(() => {
    const from = display;
    const delta: LatLng = [target[0] - from[0], target[1] - from[1]];
    if (delta[0] === 0 && delta[1] === 0) return;
    let start: number | null = null;
    function step(ts: number) {
      if (start === null) start = ts;
      const progress = Math.min(1, (ts - start) / durationMs);
      const eased = 1 - (1 - progress) ** 3;
      setDisplay([from[0] + delta[0] * eased, from[1] + delta[1] * eased]);
      if (progress < 1) rafRef.current = requestAnimationFrame(step);
    }
    rafRef.current = requestAnimationFrame(step);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
    // Intentionally omits `display` — see useAnimatedNumber for the same rationale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target[0], target[1], durationMs]);

  return display;
}
