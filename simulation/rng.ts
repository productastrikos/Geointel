// One seeded deterministic RNG for the whole simulation (engine, state init,
// and — via seed/kpiValues.ts's own copy being retired in a later stage —
// everywhere else that needs reproducible "randomness"). Same algorithm as
// the two near-duplicate copies that predate this file (server/seed/lib/rng.ts,
// server/seed/kpiValues.ts): FNV-1a seed hash -> mulberry32 PRNG.

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Rng = () => number;

/** Deterministic RNG seeded from a string key — same key always produces the same sequence. */
export function createRng(seed: string): Rng {
  return mulberry32(hashSeed(seed));
}

/** A multiplier in [1-pct, 1+pct], drawn from `rng`. */
export function jitter(rng: Rng, pct = 0.18): number {
  return 1 + (rng() * 2 - 1) * pct;
}

/** An integer in [min, max], drawn from `rng`. */
export function rngInt(rng: Rng, min: number, max: number): number {
  return Math.floor(min + rng() * (max - min + 1));
}
