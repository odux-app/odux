/**
 * A stream of numbers in [0, 1) that is the same for the same seed, so a
 * run with the same seed makes the same changes. Mulberry32: small and fast,
 * which is all a benchmark's randomness needs; it is no use for secrets.
 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
