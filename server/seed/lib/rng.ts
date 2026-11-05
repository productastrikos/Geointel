function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * Deterministic ~95-day hourly history ending exactly at `currentValue`, so the KPI drawer's trend
 * chart has real historical rows to query for every horizon up to 90D (not just the 24H/7D ones) —
 * this is the "pre-event baseline" backfill the live engine's own history then continues forward
 * from. Same seed -> same series, every run.
 */
export function kpiHistory(seedKey: string, currentValue: number, points = 95 * 24): { hoursAgo: number; value: number }[] {
  const rng = mulberry32(hashSeed(seedKey));
  const startValue = Math.max(0, currentValue * (0.35 + rng() * 0.25));
  const out: { hoursAgo: number; value: number }[] = [];
  for (let i = points; i >= 0; i--) {
    const progress = 1 - i / points;
    const eased = progress ** 1.4;
    const noise = (rng() - 0.5) * currentValue * 0.03;
    const value = Math.max(0, Math.round(startValue + (currentValue - startValue) * eased + noise));
    out.push({ hoursAgo: i, value });
  }
  out[out.length - 1] = { hoursAgo: 0, value: currentValue };
  return out;
}
