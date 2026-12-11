// Builds a level's height map from a short list of hand-placed shapes.
import { makeNoise, smooth, clamp } from "./noise.js";

export const T = { GRASS: 0, SAND: 1, ROCK: 2, STONE: 3, ASH: 4 };
export const MAX_H = 12;

function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const L = dx * dx + dy * dy;
  let t = L ? ((px - x1) * dx + (py - y1) * dy) / L : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

// Distance to a polyline [[x,y],[x,y],...]
function polyDist(px, py, pts) {
  let m = Infinity;
  for (let k = 0; k < pts.length - 1; k++) m = Math.min(m, segDist(px, py, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]));
  if (pts.length === 1) m = Math.hypot(px - pts[0][0], py - pts[0][1]);
  return m;
}

const TYPES = { grass: T.GRASS, sand: T.SAND, rock: T.ROCK, stone: T.STONE, ash: T.ASH };

export function buildTerrain(spec) {
  const { W, H } = spec;
  const N = W * H;
  const g = new Float32Array(N).fill(spec.base ?? 3);
  const t = new Uint8Array(N).fill(TYPES[spec.soil || "grass"]);
  const noise = makeNoise(spec.seed || 1);
  const each = (fn) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) fn(y * W + x, x + 0.5, y + 0.5, x, y);
  };
  for (const op of spec.terrain || []) {
    const [k] = op;
    if (k === "tilt") each((i, x, y) => { g[i] += op[1] * (x - W / 2) + op[2] * (y - H / 2); });
    else if (k === "hill") each((i, x, y) => { const d = Math.hypot(x - op[1], y - op[2]); g[i] += op[4] * Math.exp(-(d * d) / (op[3] * op[3])); });
    else if (k === "mesa" || k === "basin") {
      const soft = op[5] ?? 1.5, s = k === "mesa" ? 1 : -1;
      each((i, x, y) => { const d = Math.hypot(x - op[1], y - op[2]); g[i] += s * op[4] * (1 - smooth(op[3] - soft, op[3], d)); });
    } else if (k === "ridge" || k === "trench") {
      // ["ridge", [[x,y],...], halfWidth, height, soft]
      const soft = op[4] ?? 1.2, s = k === "ridge" ? 1 : -1;
      each((i, x, y) => { const d = polyDist(x, y, op[1]); g[i] += s * op[3] * (1 - smooth(op[2] - soft, op[2], d)); });
    } else if (k === "flat") {
      // ["flat", [[x,y],...], halfWidth, height, soft] pulls ground toward a height
      const soft = op[4] ?? 1.2;
      each((i, x, y) => { const d = polyDist(x, y, op[1]); const m = 1 - smooth(op[2] - soft, op[2], d); g[i] += (op[3] - g[i]) * m; });
    } else if (k === "noise") each((i, x, y) => { g[i] += noise(x * (op[2] || 0.17), y * (op[2] || 0.17)) * op[1]; });
    else if (k === "paint") {
      // ["paint", type, "circle", x, y, r] | ["paint", type, "line", pts, w] | ["paint", type, "rect", x1,y1,x2,y2]
      const ty = TYPES[op[1]];
      if (op[2] === "circle") each((i, x, y) => { if (Math.hypot(x - op[3], y - op[4]) < op[5] + noise(x * 0.5, y * 0.5) * 0.6) t[i] = ty; });
      else if (op[2] === "line") each((i, x, y) => { if (polyDist(x, y, op[3]) < op[4] + noise(x * 0.5, y * 0.5) * 0.4) t[i] = ty; });
      else if (op[2] === "rect") each((i, x, y, cx, cy) => { if (cx >= op[3] && cy >= op[4] && cx <= op[5] && cy <= op[6]) t[i] = ty; });
    } else if (k === "below") each((i) => { if (g[i] < op[1] && t[i] !== T.ROCK) t[i] = TYPES[op[2]]; });
    else if (k === "above") each((i) => { if (g[i] > op[1]) t[i] = TYPES[op[2]]; });
  }
  for (let i = 0; i < N; i++) g[i] = clamp(g[i], 0, MAX_H);
  return { g, t };
}
