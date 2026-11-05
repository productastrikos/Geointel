import { useEffect, useRef, useState } from 'react';

/** Eases a displayed number toward `target` over `durationMs` instead of snapping — used for live KPI card values. */
export function useAnimatedNumber(target: number, durationMs = 600): number {
  const [display, setDisplay] = useState(target);
  const rafRef = useRef<number>();

  useEffect(() => {
    const from = display;
    const delta = target - from;
    if (delta === 0) return;
    let start: number | null = null;
    function step(ts: number) {
      if (start === null) start = ts;
      const progress = Math.min(1, (ts - start) / durationMs);
      const eased = 1 - (1 - progress) ** 3;
      setDisplay(from + delta * eased);
      if (progress < 1) rafRef.current = requestAnimationFrame(step);
    }
    rafRef.current = requestAnimationFrame(step);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
    // Intentionally omits `display` — each animation should run from wherever the
    // last one left off, not restart whenever the eased value itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, durationMs]);

  return display;
}
