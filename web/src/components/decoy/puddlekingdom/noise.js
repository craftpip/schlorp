// Small deterministic helpers: seeded random numbers and value noise.

export function rng(seed) {
  let a = seed >>> 0 || 1;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export function smooth(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2(x, y, s) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Value noise in [-1, 1], 2 octaves, smooth.
export function makeNoise(seed) {
  const one = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
    const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
  };
  return (x, y) => one(x, y) * 0.7 + one(x * 2.1 + 17.3, y * 2.1 - 9.1) * 0.3;
}

// Tileable noise texture, values in [0, 1].
export function tileNoise(size, seed, cells = 8) {
  const out = new Float32Array(size * size);
  const grid = new Float32Array(cells * cells);
  const r = rng(seed);
  for (let i = 0; i < grid.length; i++) grid[i] = r();
  const g = (x, y) => grid[((y + cells) % cells) * cells + ((x + cells) % cells)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * cells, gy = (y / size) * cells;
      const xi = Math.floor(gx), yi = Math.floor(gy);
      let fx = gx - xi, fy = gy - yi;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      out[y * size + x] = lerp(lerp(g(xi, yi), g(xi + 1, yi), fx), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), fx), fy);
    }
  }
  return out;
}

const SYL_A = ["Pib", "Mo", "Dew", "Wob", "Plin", "Bu", "Lu", "Tib", "Squi", "Gloo", "Nim", "Pud", "Bli", "Fen", "Moss", "Rin", "Sol", "Tup"];
const SYL_B = ["ble", "bo", "ly", "kin", "pip", "sy", "do", "let", "nee", "wick", "bee", "zle", "mo", "dle", "py", "lo"];
export function puddlingName(r) {
  return SYL_A[Math.floor(r() * SYL_A.length)] + SYL_B[Math.floor(r() * SYL_B.length)];
}
