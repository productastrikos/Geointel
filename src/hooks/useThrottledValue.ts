import { useEffect, useRef, useState } from 'react';

/** Applies `value` at most once per `intervalMs` (trailing-edge) — for throttling chart redraws against a high-frequency live source. */
export function useThrottledValue<T>(value: T, intervalMs = 3000): T {
  const [throttled, setThrottled] = useState(value);
  const lastAppliedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    const elapsed = Date.now() - lastAppliedAt.current;
    if (elapsed >= intervalMs) {
      lastAppliedAt.current = Date.now();
      setThrottled(value);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      lastAppliedAt.current = Date.now();
      setThrottled(value);
    }, intervalMs - elapsed);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [value, intervalMs]);

  return throttled;
}
