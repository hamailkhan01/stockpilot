/** Small seeded random generator (mulberry32), so sample data is the same on every run. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** Roughly normal noise (sum of uniforms). */
  const normal = () => (next() + next() + next() + next() - 2) / 0.5774;
  return { next, normal };
}
