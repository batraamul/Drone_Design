/**
 * Seeded pseudo-random numbers for repeatable simulations (Build 8).
 *
 * mulberry32 gives a fast 32-bit generator; gaussian() uses the Box–Muller transform.
 * The same seed always gives the same sequence on every browser, so simulated data,
 * tests and published figures can be reproduced exactly.
 */
export function createRandom(seed = 1) {
  let a = (Math.floor(seed) >>> 0) || 0x9e3779b9;
  let spare = null;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gaussian = (sigma = 1) => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s * sigma;
    }
    let u = 0;
    while (u <= 1e-12) u = uniform();
    const v = uniform();
    const r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v) * sigma;
  };
  return { uniform, gaussian, range: (lo, hi) => lo + (hi - lo) * uniform() };
}

/** Complementary error function (Numerical Recipes erfcc; fractional error < 1.2e-7). */
export function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}

/** Gaussian tail probability Q(x) = ½ erfc(x/√2). */
export const qFunction = (x) => 0.5 * erfc(x / Math.SQRT2);

export const rms = (values) => (values.length ? Math.sqrt(values.reduce((s, v) => s + v * v, 0) / values.length) : NaN);
