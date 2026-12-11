// Canvas renderer: shaded terrain, animated liquid, the village, effects.
// Terrain is baked into an offscreen canvas (re-baked locally when dug);
// the liquid is rebuilt each frame as a small image with smooth shorelines,
// foam, ripples that drift with the flow and glints, then scaled up.
import { T } from "./terrain.js";
import { tileNoise, rng, clamp, lerp } from "./noise.js";

const NT = 128;
const NOISE = tileNoise(NT, 77, 8);
const NOISE2 = tileNoise(NT, 1234, 16);
const TAU = Math.PI * 2;

function hash(x, y) {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const FLOWER_COLS = ["#ffffff", "#ffd6e8", "#ffe78a", "#d9c7ff", "#ffb3a7", "#bfe8ff"];

function typeColor(type, h, region) {
  const k = clamp((h - 1.5) / 7, 0, 1);
  switch (type) {
    case T.SAND: return [lerp(234, 222, k), lerp(214, 198, k), lerp(166, 150, k)];
    case T.ROCK: return [lerp(168, 194, k), lerp(160, 186, k), lerp(156, 180, k)];
    case T.STONE: return [118, 110, 128];
    case T.ASH: return [lerp(198, 168, k), lerp(180, 150, k), lerp(160, 140, k)];
    default:
      return region === 1
        ? [lerp(150, 112, k), lerp(200, 170, k), lerp(132, 112, k)]
        : [lerp(172, 108, k), lerp(222, 178, k), lerp(140, 104, k)];
  }
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.w = 1; this.h = 1; this.dpr = 1;
    this.cam = { x: 0, y: 0, z: 30 };
    this.particles = [];
    this.floaters = [];
    this.quality = "high";
    this.liq = document.createElement("canvas");
    this.liqCtx = this.liq.getContext("2d");
    this.glowSprite = this.makeGlow();
    this.insets = { top: 0, bottom: 0, left: 0, right: 0 };
    this.off = {};
  }

  makeGlow() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.35, "rgba(255,255,255,0.45)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  }

  setQuality(q) {
    this.quality = q;
    if (this.game) this.setGame(this.game, true);
  }

  resize(w, h, dpr) {
    this.w = w; this.h = h;
    this.dpr = Math.min(dpr, this.quality === "low" ? 1 : this.quality === "medium" ? 1.5 : 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  }

  setGame(game, keepCam = false) {
    this.game = game;
    const W = game.W, H = game.H;
    this.TS = this.quality === "high" ? 24 : this.quality === "medium" ? 18 : 12;
    this.LS = this.quality === "high" ? 8 : this.quality === "medium" ? 6 : 4;
    this.region = game.lv.region || 0;
    this.canvas.parentElement?.setAttribute("data-region", String(this.region));
    this.terr = document.createElement("canvas");
    this.terr.width = W * this.TS; this.terr.height = H * this.TS;
    this.tctx = this.terr.getContext("2d");
    this.liq.width = W * this.LS; this.liq.height = H * this.LS;
    this.liqImg = this.liqCtx.createImageData(this.liq.width, this.liq.height);
    this.liqBuf = new Uint32Array(this.liqImg.data.buffer);
    const N = W * H;
    this.cs = new Float32Array(N); this.cr = new Float32Array(N); this.cg = new Float32Array(N); this.cb = new Float32Array(N);
    this.ca = new Float32Array(N); this.cv = new Float32Array(N); this.cw = new Float32Array(N);
    this.cl = new Float32Array(N); this.ch = new Float32Array(N);
    this.shade = new Float32Array(N);
    this.colR = new Float32Array(N); this.colG = new Float32Array(N); this.colB = new Float32Array(N);
    this.bakeAll();
    this.makeDecor();
    if (!keepCam) this.fit();
    this.particles.length = 0;
  }

  // ---------- camera ----------
  fit() {
    const g = this.game;
    const ins = this.insets;
    const aw = this.w - ins.left - ins.right, ah = this.h - ins.top - ins.bottom;
    const z = Math.min(aw / (g.W + 1.2), ah / (g.H + 2.2));
    this.cam.z = Math.max(6, z);
    this.cam.x = g.W / 2 - (ins.left - ins.right) / 2 / this.cam.z;
    this.cam.y = g.H / 2 + 0.5 - (ins.top - ins.bottom) / 2 / this.cam.z;
    this.minZ = this.cam.z * 0.8;
    this.maxZ = Math.max(this.cam.z * 4, 70);
  }
  clampCam() {
    const g = this.game, c = this.cam;
    c.z = clamp(c.z, this.minZ || 4, this.maxZ || 120);
    const hw = this.w / 2 / c.z, hh = this.h / 2 / c.z;
    const mx = Math.max(0, g.W / 2 - hw + 3), my = Math.max(0, g.H / 2 - hh + 3);
    c.x = clamp(c.x, g.W / 2 - mx - 1, g.W / 2 + mx + 1);
    c.y = clamp(c.y, g.H / 2 - my - 1, g.H / 2 + my + 2);
  }
  toWorld(sx, sy) {
    const c = this.cam;
    return { x: (sx - this.w / 2) / c.z + c.x, y: (sy - this.h / 2) / c.z + c.y };
  }
  toScreen(wx, wy) {
    const c = this.cam;
    return { x: (wx - c.x) * c.z + this.w / 2, y: (wy - c.y) * c.z + this.h / 2 };
  }
  zoomAt(sx, sy, f) {
    const before = this.toWorld(sx, sy);
    this.cam.z = clamp(this.cam.z * f, this.minZ || 4, this.maxZ || 120);
    const after = this.toWorld(sx, sy);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
    this.clampCam();
  }

  // ---------- terrain baking ----------
  cellBase(i) {
    const w = this.game.world, W = this.game.W, H = this.game.H;
    const x = i % W, y = (i / W) | 0;
    const g = w.g;
    const gl = g[x > 0 ? i - 1 : i], gr = g[x < W - 1 ? i + 1 : i], gu = g[y > 0 ? i - W : i], gd = g[y < H - 1 ? i + W : i];
    const gx = (gr - gl) / 2, gy = (gd - gu) / 2;
    const lap = gl + gr + gu + gd - 4 * g[i];
    this.shade[i] = clamp(1 + (gx + gy) * -0.24, 0.7, 1.12) - clamp(lap * 0.04, -0.06, 0.1);
    const c = typeColor(w.t[i], g[i], this.region);
    const n = (hash(x, y) - 0.5) * 10;
    this.colR[i] = c[0] + n; this.colG[i] = c[1] + n; this.colB[i] = c[2] + n * 0.6;
  }

  bakeAll() {
    const g = this.game;
    for (let i = 0; i < g.W * g.H; i++) this.cellBase(i);
    this.bakeRect(0, 0, g.W - 1, g.H - 1);
    this.bakedG = Float32Array.from(g.world.g);
    this.bakedT = Uint8Array.from(g.world.t);
    this.tilesX = Math.ceil(g.W / 6); this.tilesY = Math.ceil(g.H / 6);
    this.dirtyTiles = new Uint8Array(this.tilesX * this.tilesY);
  }

  // Re-bake only the tiles whose ground changed (digging, lava turning to
  // stone), a couple per frame so there is never a hitch.
  updateTerrain(gm) {
    const w = gm.world, W = gm.W, H = gm.H;
    if (gm.terrainDirty === "all") { gm.terrainDirty = null; this.bakeAll(); return; }
    gm.terrainDirty = null;
    const bg = this.bakedG, bt = this.bakedT, tx = this.tilesX;
    for (let i = 0; i < W * H; i++) {
      if (Math.abs(w.g[i] - bg[i]) > 0.02 || w.t[i] !== bt[i]) {
        const x = i % W, y = (i / W) | 0;
        // neighbours' shading changes too
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const xx = x + ox, yy = y + oy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          this.dirtyTiles[((yy / 6) | 0) * tx + ((xx / 6) | 0)] = 1;
        }
        bg[i] = w.g[i]; bt[i] = w.t[i];
      }
    }
    let budget = 3;
    for (let k = 0; k < this.dirtyTiles.length && budget > 0; k++) {
      if (!this.dirtyTiles[k]) continue;
      this.dirtyTiles[k] = 0; budget--;
      const x0 = (k % tx) * 6, y0 = ((k / tx) | 0) * 6;
      const x1 = Math.min(W - 1, x0 + 5), y1 = Math.min(H - 1, y0 + 5);
      for (let y = Math.max(0, y0 - 1); y <= Math.min(H - 1, y1 + 1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(W - 1, x1 + 1); x++) this.cellBase(y * W + x);
      this.bakeRect(x0, y0, x1, y1);
    }
  }

  bakeCells(list) {
    // list: [x, y, x, y, ...] of changed cells
    const g = this.game;
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let k = 0; k < list.length; k += 2) {
      x0 = Math.min(x0, list[k]); x1 = Math.max(x1, list[k]);
      y0 = Math.min(y0, list[k + 1]); y1 = Math.max(y1, list[k + 1]);
    }
    if (x1 < 0) return;
    x0 = Math.max(0, x0 - 3); y0 = Math.max(0, y0 - 3); x1 = Math.min(g.W - 1, x1 + 3); y1 = Math.min(g.H - 1, y1 + 3);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.cellBase(y * g.W + x);
    this.bakeRect(x0 + 1 > 0 ? x0 + 1 : 0, y0 + 1 > 0 ? y0 + 1 : 0, Math.max(0, x1 - 1), Math.max(0, y1 - 1));
  }

  bakeRect(cx0, cy0, cx1, cy1) {
    const gm = this.game, W = gm.W, H = gm.H, TS = this.TS;
    const G = gm.world.g, TT = gm.world.t;
    const px0 = cx0 * TS, py0 = cy0 * TS, pw = (cx1 - cx0 + 1) * TS, ph = (cy1 - cy0 + 1) * TS;
    const img = this.tctx.createImageData(pw, ph);
    const buf = new Uint32Array(img.data.buffer);
    const { shade, colR, colG, colB } = this;
    const prevBand = new Int32Array(pw);
    for (let py = 0; py < ph; py++) {
      const wy = (py0 + py + 0.5) / TS - 0.5;
      let j0 = Math.floor(wy); let fv = wy - j0;
      if (j0 < 0) { j0 = 0; fv = 0; } if (j0 >= H - 1) { j0 = H - 2; fv = 1; }
      let lastBand = 0;
      for (let px = 0; px < pw; px++) {
        const gx = px0 + px;
        const wx = (gx + 0.5) / TS - 0.5;
        let i0 = Math.floor(wx); let fu = wx - i0;
        if (i0 < 0) { i0 = 0; fu = 0; } if (i0 >= W - 1) { i0 = W - 2; fu = 1; }
        const a = j0 * W + i0, b = a + 1, c = a + W, d = c + 1;
        const wa = (1 - fu) * (1 - fv), wb = fu * (1 - fv), wc = (1 - fu) * fv, wd = fu * fv;
        const h = G[a] * wa + G[b] * wb + G[c] * wc + G[d] * wd;
        let s = shade[a] * wa + shade[b] * wb + shade[c] * wc + shade[d] * wd;
        let r = colR[a] * wa + colR[b] * wb + colR[c] * wc + colR[d] * wd;
        let g = colG[a] * wa + colG[b] * wb + colG[c] * wc + colG[d] * wd;
        let bl = colB[a] * wa + colB[b] * wb + colB[c] * wc + colB[d] * wd;
        // texture
        const nx = gx & (NT - 1), ny = (py0 + py) & (NT - 1);
        const n = NOISE[ny * NT + nx] - 0.5, n2 = NOISE2[ny * NT + nx] - 0.5;
        const ci = (Math.round(wy) < 0 ? 0 : Math.min(H - 1, Math.round(wy + 0.0001))) * W + Math.min(W - 1, Math.max(0, Math.round(wx)));
        const ty = TT[ci];
        let tex = n * 14 + n2 * 8;
        const hp = hash(gx, py0 + py);
        if (ty === T.GRASS) { if (hp < 0.05) tex -= 16; else if (hp > 0.97) tex += 14; }
        else if (ty === T.SAND) { if (hp < 0.04) tex -= 12; tex *= 0.6; }
        else if (ty === T.ROCK) { tex = n * 26 + (n2 > 0.28 ? -20 : 0); }
        else if (ty === T.STONE) { tex = n * 18 + (Math.abs(n2) < 0.03 ? -38 : 0) + (hp > 0.985 ? 20 : 0); }
        else if (ty === T.ASH) { if (hp < 0.06) tex -= 22; }
        // contours every half unit
        const band = Math.floor(h * 2);
        let line = 0;
        if (px > 0 && band !== lastBand) line = 1;
        if (py > 0 && band !== prevBand[px]) line = 1;
        lastBand = band; prevBand[px] = band;
        s += line ? -0.13 : 0;
        r = (r + tex) * s; g = (g + tex) * s; bl = (bl + tex * 0.7) * s;
        // gentle edge darkening near the map border
        const ex = Math.min(gx, W * TS - 1 - gx), ey = Math.min(py0 + py, H * TS - 1 - (py0 + py));
        const e = Math.min(ex, ey);
        if (e < 3) { const k = 0.85 + e * 0.05; r *= k; g *= k; bl *= k; }
        buf[py * pw + px] = (255 << 24) | (clamp(bl, 0, 255) << 16) | (clamp(g, 0, 255) << 8) | clamp(r, 0, 255);
      }
    }
    this.tctx.putImageData(img, px0, py0);
    // small details: tufts, pebbles, cracks (clipped to the rect)
    const ctx = this.tctx;
    ctx.save();
    ctx.beginPath(); ctx.rect(px0, py0, pw, ph); ctx.clip();
    for (let y = Math.max(0, cy0 - 1); y <= Math.min(H - 1, cy1 + 1); y++) {
      for (let x = Math.max(0, cx0 - 1); x <= Math.min(W - 1, cx1 + 1); x++) {
        const i = y * W + x, ty = TT[i];
        const r0 = hash(x * 3 + 1, y * 7 + 2);
        const cx = (x + 0.2 + hash(x, y + 9) * 0.6) * TS, cy = (y + 0.2 + hash(x + 5, y) * 0.6) * TS;
        if (ty === T.GRASS && r0 < 0.55) {
          ctx.strokeStyle = this.region === 1 ? "rgba(60,110,70,0.45)" : "rgba(70,130,60,0.45)";
          ctx.lineWidth = Math.max(1, TS / 18);
          const s = TS * 0.16;
          ctx.beginPath();
          ctx.moveTo(cx - s, cy); ctx.quadraticCurveTo(cx - s * 0.6, cy - s * 0.8, cx - s * 0.9, cy - s * 1.4);
          ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + s * 0.1, cy - s, cx + s * 0.2, cy - s * 1.7);
          ctx.moveTo(cx + s, cy); ctx.quadraticCurveTo(cx + s * 0.7, cy - s * 0.7, cx + s * 1.1, cy - s * 1.3);
          ctx.stroke();
        } else if ((ty === T.ROCK && r0 < 0.6) || (ty === T.ASH && r0 < 0.25)) {
          const rr = TS * (0.08 + r0 * 0.12);
          ctx.fillStyle = "rgba(60,50,60,0.18)";
          ctx.beginPath(); ctx.ellipse(cx + rr * 0.3, cy + rr * 0.4, rr * 1.1, rr * 0.7, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = ty === T.ROCK ? "#d9d2ca" : "#8f8178";
          ctx.beginPath(); ctx.ellipse(cx, cy, rr, rr * 0.75, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,0.35)";
          ctx.beginPath(); ctx.ellipse(cx - rr * 0.3, cy - rr * 0.3, rr * 0.4, rr * 0.25, 0, 0, TAU); ctx.fill();
        } else if (ty === T.SAND && r0 < 0.18) {
          ctx.fillStyle = "rgba(255,255,255,0.55)";
          ctx.beginPath(); ctx.ellipse(cx, cy, TS * 0.07, TS * 0.045, r0 * 6, 0, TAU); ctx.fill();
          ctx.strokeStyle = "rgba(180,140,110,0.5)"; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(cx, cy, TS * 0.07, 0.3, 2.6); ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // ---------- decorations ----------
  makeDecor() {
    const gm = this.game, W = gm.W, H = gm.H, w = gm.world;
    const r = rng((gm.lv.seed || 3) * 31 + 7);
    const busy = new Uint8Array(W * H);
    const mark = (x, y, rad) => {
      for (let oy = -rad; oy <= rad; oy++) for (let ox = -rad; ox <= rad; ox++) {
        const xx = x + ox, yy = y + oy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H) busy[yy * W + xx] = 1;
      }
    };
    for (const o of gm.things) mark(o.x, o.y, 2);
    if (gm.jar) mark(gm.jar.x, gm.jar.y, 2);
    if (gm.gauge) mark(gm.gauge.x, gm.gauge.y, 2);
    for (const l of gm.lanterns) mark(l.x, l.y, 1);
    for (const p of gm.lv.grow?.plots || []) mark(p[0], p[1], 1);
    this.flowers = [];
    this.bushes = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (w.d[i] > 0.01 || w.sea[i]) continue;
      const ty = w.t[i];
      if (ty === T.GRASS) {
        const n = r() < 0.32 ? 1 + (r() < 0.4 ? 1 : 0) : 0;
        for (let k = 0; k < n; k++) this.flowers.push({ x: x + 0.15 + r() * 0.7, y: y + 0.2 + r() * 0.7, i, c: FLOWER_COLS[Math.floor(r() * FLOWER_COLS.length)], ph: r() * TAU, s: 0.7 + r() * 0.5, g0: w.g[i] });
        if (!busy[i] && r() < 0.05) this.bushes.push({ x: x + 0.5, y: y + 0.6, i, s: 0.7 + r() * 0.5, kind: this.region === 1 ? "palm" : r() < 0.35 ? "tree" : "bush", ph: r() * TAU, g0: w.g[i], hue: r() });
      } else if ((ty === T.ROCK || ty === T.ASH) && !busy[i] && r() < 0.04) {
        this.bushes.push({ x: x + 0.5, y: y + 0.6, i, s: 0.6 + r() * 0.5, kind: "boulder", ph: 0, g0: w.g[i], hue: r() });
      }
    }
    this.bushes.sort((a, b) => a.y - b.y);
  }

  // ---------- liquid ----------
  buildLiquid(time) {
    const gm = this.game, w = gm.world, W = gm.W, H = gm.H, N = W * H;
    const { cs, cr, cg, cb, ca, cl, ch, cw } = this;
    const d = w.d, g = w.g;
    let anyLava = false;
    // per cell surface + colour
    for (let i = 0; i < N; i++) {
      const dep = d[i];
      cw[i] = w.wet[i];
      if (dep > 0.003) {
        cs[i] = g[i] + dep;
        const h = w.fh[i], m = w.fm[i], l = w.fl[i], s = w.fs[i];
        const deep = clamp(dep / 1.6, 0, 1);
        // water: shallow aqua to deep blue; sea a little greener
        let r = lerp(120, 52, deep), gg = lerp(214, 132, deep), b = lerp(226, 206, deep);
        if (s > 0) { r = lerp(r, lerp(96, 40, deep), s); gg = lerp(gg, lerp(200, 120, deep), s); b = lerp(b, lerp(214, 186, deep), s); }
        r = lerp(r, lerp(176, 140, deep), m); gg = lerp(gg, lerp(140, 106, deep), m); b = lerp(b, lerp(96, 70, deep), m);
        r = lerp(r, 250, h); gg = lerp(gg, lerp(196, 160, deep), h); b = lerp(b, lerp(80, 40, deep), h);
        r = lerp(r, 255, l); gg = lerp(gg, 112, l); b = lerp(b, 40, l);
        cr[i] = r; cg[i] = gg; cb[i] = b;
        ca[i] = Math.min(1, 0.62 + deep * 0.3 + h * 0.3 + l * 0.4 + m * 0.2);
        cl[i] = l; ch[i] = h;
        if (l > 0.3) anyLava = true;
      } else {
        cs[i] = -1; cl[i] = 0; ch[i] = 0; ca[i] = 0;
      }
    }
    // dry cells next to liquid borrow the neighbour's surface so the
    // interpolated shoreline follows the ground.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (cs[i] >= 0) continue;
      let best = -1, bi = -1;
      if (x > 0 && cs[i - 1] > best && d[i - 1] > 0.003) { best = cs[i - 1]; bi = i - 1; }
      if (x < W - 1 && cs[i + 1] > best && d[i + 1] > 0.003) { best = cs[i + 1]; bi = i + 1; }
      if (y > 0 && cs[i - W] > best && d[i - W] > 0.003) { best = cs[i - W]; bi = i - W; }
      if (y < H - 1 && cs[i + W] > best && d[i + W] > 0.003) { best = cs[i + W]; bi = i + W; }
      if (bi >= 0) { cs[i] = Math.min(best, g[i] + 0.0); cr[i] = cr[bi]; cg[i] = cg[bi]; cb[i] = cb[bi]; ca[i] = ca[bi]; cl[i] = cl[bi]; ch[i] = ch[bi]; cs[i] = best - 0.02; }
      else cs[i] = g[i] - 0.04;
    }
    this.hasLava = anyLava;
    const sea = w.sea;
    const LS = this.LS, PW = W * LS, PH = H * LS;
    const buf = this.liqBuf;
    const vx = w.vx, vy = w.vy;
    const ph1 = (time * 0.35) % 1, ph2 = (ph1 + 0.5) % 1;
    const wt1 = 1 - Math.abs(1 - 2 * ph1), wt2 = 1 - wt1;
    const drift = time * 0.6;
    const nscale = 9 / LS;
    for (let py = 0; py < PH; py++) {
      const wy = (py + 0.5) / LS - 0.5;
      let j0 = Math.floor(wy), fv = wy - j0;
      if (j0 < 0) { j0 = 0; fv = 0; } if (j0 >= H - 1) { j0 = H - 2; fv = 1; }
      const row = py * PW;
      for (let px = 0; px < PW; px++) {
        const wx = (px + 0.5) / LS - 0.5;
        let i0 = Math.floor(wx), fu = wx - i0;
        if (i0 < 0) { i0 = 0; fu = 0; } if (i0 >= W - 1) { i0 = W - 2; fu = 1; }
        const a = j0 * W + i0, b = a + 1, c = a + W, e = c + 1;
        if (ca[a] === 0 && ca[b] === 0 && ca[c] === 0 && ca[e] === 0) {
          const wet = cw[a] + cw[b] + cw[c] + cw[e];
          buf[row + px] = wet > 0.05 ? (((Math.min(1, wet * 0.25) * 46) | 0) << 24) | (40 << 16) | (70 << 8) | 90 : 0;
          continue;
        }
        const wa = (1 - fu) * (1 - fv), wb = fu * (1 - fv), wc = (1 - fu) * fv, wd = fu * fv;
        const s = cs[a] * wa + cs[b] * wb + cs[c] * wc + cs[e] * wd;
        const gg = g[a] * wa + g[b] * wb + g[c] * wc + g[e] * wd;
        const dep = s - gg;
        if (dep <= 0) {
          const wet = cw[a] * wa + cw[b] * wb + cw[c] * wc + cw[e] * wd;
          buf[row + px] = wet > 0.05 ? (((wet * 50) | 0) << 24) | (40 << 16) | (70 << 8) | 90 : 0;
          continue;
        }
        let r = cr[a] * wa + cr[b] * wb + cr[c] * wc + cr[e] * wd;
        let G = cg[a] * wa + cg[b] * wb + cg[c] * wc + cg[e] * wd;
        let B = cb[a] * wa + cb[b] * wb + cb[c] * wc + cb[e] * wd;
        let al = ca[a] * wa + ca[b] * wb + ca[c] * wc + ca[e] * wd;
        const lav = cl[a] * wa + cl[b] * wb + cl[c] * wc + cl[e] * wd;
        const hon = ch[a] * wa + ch[b] * wb + ch[c] * wc + ch[e] * wd;
        let fvx = vx[a] * wa + vx[b] * wb + vx[c] * wc + vx[e] * wd;
        let fvy = vy[a] * wa + vy[b] * wb + vy[c] * wc + vy[e] * wd;
        if (sea[a] | sea[b] | sea[c] | sea[e]) { fvx *= 0.1; fvy *= 0.1; }
        fvx = clamp(fvx, -1, 1); fvy = clamp(fvy, -1, 1);
        // flow-advected ripple noise (two phases blended)
        const ux = px * nscale, uy = py * nscale;
        const fl = 18 / LS;
        const sx1 = (ux - fvx * ph1 * fl * 6 + drift) | 0, sy1 = (uy - fvy * ph1 * fl * 6 + drift * 0.4) | 0;
        const sx2 = (ux - fvx * ph2 * fl * 6 + drift + 37) | 0, sy2 = (uy - fvy * ph2 * fl * 6 + drift * 0.4 + 51) | 0;
        const n = NOISE2[(sy1 & (NT - 1)) * NT + (sx1 & (NT - 1))] * wt1 + NOISE2[(sy2 & (NT - 1)) * NT + (sx2 & (NT - 1))] * wt2;
        const n0 = NOISE2[(((py * nscale * 1.3 + time * 5) | 0) & (NT - 1)) * NT + (((px * nscale * 1.3 - time * 3) | 0) & (NT - 1))];
        const speed = Math.min(1, Math.abs(fvx) + Math.abs(fvy));
        const edge = 1 - smoothstep(0, 0.022 + lav * 0.05, dep);
        if (lav > 0.5) {
          // lava: a glowing core under drifting dark plates with bright cracks
          const pulse = 0.85 + 0.15 * Math.sin(time * 2.5 + n * 7);
          const thin = 1 - smoothstep(0.0, 0.7, dep);
          const plate = smoothstep(0.52 - thin * 0.16, 0.3 - thin * 0.16, n0);
          const crack = 1 - smoothstep(0.015, 0.06, Math.abs(n - 0.5));
          r = 255; G = lerp(120, 205, n * pulse); B = lerp(30, 80, n);
          r = lerp(r, 92, plate * 0.9); G = lerp(G, 52, plate * 0.9); B = lerp(B, 58, plate * 0.9);
          if (crack > 0) { const c = crack * plate; r = lerp(r, 255, c); G = lerp(G, 170, c); B = lerp(B, 60, c); }
          al = 1;
        } else {
          const spec = smoothstep(0.7, 0.9, n * 0.45 + n0 * 0.55) * (0.25 + 0.3 * (1 - hon)) * smoothstep(0.03, 0.2, dep);
          const rip = (n - 0.5) * (18 + speed * 30);
          r += rip + spec * 110; G += rip + spec * 110; B += rip * 0.6 + spec * 80;
          // shoreline foam (also where water rushes)
          const foam = Math.max(edge * 0.6, speed * 0.4 * smoothstep(0.6, 0.72, n)) * (1 - hon * 0.7);
          if (foam > 0) { r = lerp(r, 248, foam * 0.8); G = lerp(G, 252, foam * 0.8); B = lerp(B, 255, foam * 0.8); }
        }
        al *= smoothstep(0, 0.035, dep);
        buf[row + px] = (((clamp(al, 0, 1) * 255) | 0) << 24) | (clamp(B, 0, 255) << 16) | (clamp(G, 0, 255) << 8) | clamp(r, 0, 255);
      }
    }
    this.liqCtx.putImageData(this.liqImg, 0, 0);
  }

  // ---------- particles ----------
  spawn(p) { if (this.particles.length < 600) this.particles.push(p); }
  burst(kind, x, y, n = 8) {
    const R = Math.random;
    for (let k = 0; k < n; k++) {
      const a = R() * TAU, sp = 0.6 + R() * 1.8;
      if (kind === "dust") this.spawn({ k: "dust", x: x + (R() - 0.5) * 0.6, y: y + (R() - 0.5) * 0.4, vx: Math.cos(a) * sp * 0.6, vy: Math.sin(a) * sp * 0.4 - 0.3, life: 0.7 + R() * 0.5, t: 0, s: 0.12 + R() * 0.12, c: "rgba(190,160,120," });
      else if (kind === "splash") this.spawn({ k: "drop", x, y, z: 0, vx: Math.cos(a) * sp * 0.7, vy: Math.sin(a) * sp * 0.5, vz: 2 + R() * 2.5, life: 1, t: 0, s: 0.05 + R() * 0.05, c: "rgba(210,245,255," });
      else if (kind === "steam") this.spawn({ k: "puff", x: x + (R() - 0.5) * 0.8, y: y + (R() - 0.5) * 0.6, vx: (R() - 0.5) * 0.3, vy: -0.6 - R() * 0.6, life: 1.2 + R(), t: 0, s: 0.2 + R() * 0.25, c: "rgba(250,250,255," });
      else if (kind === "smoke") this.spawn({ k: "puff", x: x + (R() - 0.5) * 0.3, y, vx: 0.15 + (R() - 0.5) * 0.2, vy: -0.5 - R() * 0.4, life: 2 + R(), t: 0, s: 0.15 + R() * 0.2, c: "rgba(110,100,110," });
      else if (kind === "ember") this.spawn({ k: "ember", x: x + (R() - 0.5) * 0.4, y, vx: (R() - 0.5) * 0.8, vy: -1 - R() * 1.5, life: 0.8 + R() * 0.8, t: 0, s: 0.04 + R() * 0.04, c: "rgba(255,170,60," });
      else if (kind === "heart") this.spawn({ k: "heart", x: x + (R() - 0.5) * 0.4, y: y - 0.6, vx: (R() - 0.5) * 0.3, vy: -0.7, life: 1.2, t: 0, s: 0.14, c: "rgba(255,110,150," });
      else if (kind === "spark") this.spawn({ k: "spark", x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.6 + R() * 0.4, t: 0, s: 0.06, c: `hsla(${40 + R() * 40},100%,70%,` });
      else if (kind === "debris") this.spawn({ k: "drop", x, y, z: 0.2, vx: Math.cos(a) * sp * 0.8, vy: Math.sin(a) * sp * 0.6, vz: 2 + R() * 2, life: 1.2, t: 0, s: 0.09, c: "rgba(170,120,80," });
    }
  }
  floatText(x, y, text, color = "#fff") { this.floaters.push({ x, y, text, color, t: 0 }); }

  stepParticles(dt) {
    const ps = this.particles;
    for (const p of ps) {
      p.t += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.k === "drop") { p.z += p.vz * dt; p.vz -= 9 * dt; if (p.z < 0) { p.z = 0; p.vz *= -0.3; p.vx *= 0.5; p.vy *= 0.5; } }
      if (p.k === "dust") { p.vx *= 0.94; p.vy *= 0.94; }
      if (p.k === "puff") { p.vx *= 0.98; }
    }
    this.particles = ps.filter((p) => p.t < p.life);
    for (const f of this.floaters) { f.t += dt; f.y -= dt * 0.8; }
    this.floaters = this.floaters.filter((f) => f.t < 1.3);
  }

  // ---------- lighting ----------
  light(game) {
    const p = game.t / game.dayLength;
    // 0 morning .. 0.75 golden .. 1 dusk .. 1.25 night
    const stops = [
      [0, [255, 244, 228], 0],
      [0.6, [255, 246, 226], 0],
      [0.82, [255, 196, 150], 0.22],
      [1.0, [196, 140, 190], 0.38],
      [1.2, [90, 100, 170], 0.5],
    ];
    let a = stops[0], b = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) if (p >= stops[k][0] && p <= stops[k + 1][0]) { a = stops[k]; b = stops[k + 1]; break; }
    if (p > stops[stops.length - 1][0]) a = b;
    const t = a === b ? 0 : (p - a[0]) / (b[0] - a[0]);
    const col = [0, 1, 2].map((k) => lerp(a[1][k], b[1][k], t));
    return { col, k: lerp(a[2], b[2], t), dark: smoothstep(0.78, 1.15, p) };
  }

  // ---------- main draw ----------
  draw(time, dt, ui = {}) {
    const ctx = this.ctx, gm = this.game;
    if (!gm) return;
    this.updateTerrain(gm);
    this.stepParticles(dt);
    // the sim runs at 30 Hz, so the liquid image only needs rebuilding at that rate
    const liqEvery = this.quality === "low" ? 3 : 2;
    this.liqFrame = (this.liqFrame || 0) + 1;
    if (this.liqFrame % liqEvery === 0 || !this.liqBuilt) { this.buildLiquid(time); this.liqBuilt = true; }

    const dpr = this.dpr, W = this.w, H = this.h, c = this.cam;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(c.z, c.z);
    ctx.translate(-c.x, -c.y);
    const z = c.z;
    const view = { x0: c.x - W / 2 / z - 2, y0: c.y - H / 2 / z - 2, x1: c.x + W / 2 / z + 2, y1: c.y + H / 2 / z + 2 };

    this.drawSlab(ctx, gm);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "low";
    if (!this.off.terr) ctx.drawImage(this.terr, 0, 0, gm.W, gm.H);
    // cloud shadows on the ground
    for (const cl of gm.world.clouds) {
      if (!cl.active) continue;
      ctx.fillStyle = `rgba(40,50,80,${0.16 * cl.k})`;
      ctx.beginPath(); ctx.ellipse(cl.cx + 0.6, cl.cy + 0.9, cl.r * 1.05, cl.r * 0.8, 0, 0, TAU); ctx.fill();
    }
    if (!this.off.liq) ctx.drawImage(this.liq, 0, 0, gm.W, gm.H);

    this.drawZones(ctx, gm, time);
    this.drawStructures(ctx, gm, time, "under");
    // sort tall things by y
    const items = [];
    for (const b of this.bushes) if (b.x > view.x0 && b.x < view.x1 && b.y > view.y0 && b.y < view.y1) items.push({ y: b.y, k: 0, o: b });
    for (const o of gm.things) items.push({ y: o.y + 0.75, k: 1, o });
    for (const p of gm.puds) items.push({ y: p.y, k: 2, o: p });
    for (const l of gm.lanterns) items.push({ y: l.y + 0.7, k: 3, o: l });
    if (gm.jar) items.push({ y: gm.jar.y + 0.75, k: 4, o: gm.jar });
    if (gm.gauge) items.push({ y: gm.gauge.y + 0.75, k: 5, o: gm.gauge });
    items.sort((a, b) => a.y - b.y);
    if (z > 9 && !this.off.flowers) this.drawFlowers(ctx, gm, time, view);
    for (const it of items) {
      if (it.k === 0) this.drawBush(ctx, gm, it.o, time);
      else if (it.k === 1) this.drawThing(ctx, gm, it.o, time);
      else if (it.k === 2) this.drawPud(ctx, gm, it.o, time);
      else if (it.k === 3) this.drawLantern(ctx, it.o, time, false);
      else if (it.k === 4) this.drawJar(ctx, gm, it.o, time);
      else if (it.k === 5) this.drawGauge(ctx, gm, it.o, time);
    }
    this.drawParticles(ctx, "low");
    this.drawStructures(ctx, gm, time, "over");
    // bridge path sparkle
    if (gm.bridgePath) {
      for (let k = 0; k < gm.bridgePath.length; k += 2) {
        const i = gm.bridgePath[k];
        const x = (i % gm.W) + 0.5, y = ((i / gm.W) | 0) + 0.5;
        const a = 0.35 + 0.35 * Math.sin(time * 4 - k * 0.4);
        ctx.fillStyle = `rgba(255,250,200,${a})`;
        ctx.beginPath(); ctx.arc(x, y, 0.12, 0, TAU); ctx.fill();
      }
    }
    this.drawUI(ctx, gm, ui, time);
    // rain and clouds on top
    this.drawClouds(ctx, gm, time, dt);
    this.drawParticles(ctx, "high");
    ctx.restore();

    // lighting
    const L = this.light(gm);
    if (L.k > 0.02 && !this.off.light) {
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = `rgba(${L.col[0] | 0},${L.col[1] | 0},${L.col[2] | 0},${L.k * 1.6})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
    }
    if (!this.off.glow) this.drawGlows(ctx, gm, time, L);
    // vignette

    // floating texts (screen space)
    for (const f of this.floaters) {
      const s = this.toScreen(f.x, f.y);
      const a = clamp(1.3 - f.t, 0, 1);
      ctx.font = `800 ${Math.round(clamp(z * 0.5, 12, 20))}px ui-rounded, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 3; ctx.strokeStyle = `rgba(40,40,70,${a * 0.6})`;
      ctx.strokeText(f.text, s.x, s.y);
      ctx.fillStyle = f.color; ctx.globalAlpha = a;
      ctx.fillText(f.text, s.x, s.y);
      ctx.globalAlpha = 1;
    }
  }

  drawSlab(ctx, gm) {
    const W = gm.W, H = gm.H, w = gm.world;
    // drop shadow
    ctx.fillStyle = "rgba(60,50,90,0.18)";
    ctx.beginPath();
    ctx.roundRect(0.4, 1.0, W + 0.2, H + 1.4, 0.8);
    ctx.fill();
    // front face: soil strata under the south edge
    const base = H;
    for (let x = 0; x < W; x++) {
      const i = (H - 1) * W + x;
      const top = base, hgt = 0.5 + w.g[i] * 0.12;
      const isSea = w.sea[i] && w.d[i] > 0.05;
      const grd = ctx.createLinearGradient(0, top, 0, top + hgt);
      if (isSea) { grd.addColorStop(0, "#5fb4d8"); grd.addColorStop(1, "#2d6f9e"); }
      else if (this.region === 1) { grd.addColorStop(0, "#8b6f66"); grd.addColorStop(0.5, "#6d5559"); grd.addColorStop(1, "#4b3c48"); }
      else { grd.addColorStop(0, "#b88a5e"); grd.addColorStop(0.45, "#9b6e4c"); grd.addColorStop(1, "#6e4f3f"); }
      ctx.fillStyle = grd;
      ctx.fillRect(x - 0.01, top, 1.02, hgt);
      if (!isSea) {
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.fillRect(x, top + hgt * 0.35, 1, 0.05);
        if (hash(x, 3) < 0.4) { ctx.fillStyle = "rgba(0,0,0,0.12)"; ctx.beginPath(); ctx.arc(x + hash(x, 5), top + hgt * (0.5 + hash(x, 6) * 0.4), 0.07, 0, TAU); ctx.fill(); }
      }
    }
    // side faces (thin)
    ctx.fillStyle = this.region === 1 ? "#5c4652" : "#8c6447";
    ctx.fillRect(-0.12, 0.1, 0.12, H);
    ctx.fillRect(W, 0.1, 0.12, H);
  }

  drawZones(ctx, gm, time) {
    if (gm.gauge) {
      const g = gm.gauge;
      ctx.save();
      ctx.setLineDash([0.25, 0.2]);
      ctx.lineDashOffset = -time * 0.3;
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = 0.07;
      ctx.beginPath(); ctx.arc(g.x + 0.5, g.y + 0.5, 2.6, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    const gl = gm.goals.find((x) => x.type === "bridge");
    if (gl) {
      for (const [px, py] of [gl.from, gl.to]) {
        const x = px + 0.5, y = py + 0.5;
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath(); ctx.ellipse(x + 0.1, y + 0.3, 0.3, 0.12, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#6b4f3a"; ctx.lineWidth = 0.07;
        ctx.beginPath(); ctx.moveTo(x, y + 0.3); ctx.lineTo(x, y - 0.8); ctx.stroke();
        const wv = Math.sin(time * 3 + px) * 0.08;
        ctx.fillStyle = gl.done ? "#7ee08a" : "#ff8fa3";
        ctx.beginPath(); ctx.moveTo(x, y - 0.8); ctx.quadraticCurveTo(x + 0.3, y - 0.75 + wv, x + 0.55, y - 0.62 + wv); ctx.lineTo(x, y - 0.45); ctx.fill();
      }
    }
  }

  flowerSprite(c) {
    this.fsprites = this.fsprites || {};
    if (this.fsprites[c]) return this.fsprites[c];
    const cv = document.createElement("canvas");
    cv.width = cv.height = 32;
    const g = cv.getContext("2d");
    g.translate(16, 16);
    g.fillStyle = c;
    for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; g.beginPath(); g.arc(Math.cos(a) * 6.5, Math.sin(a) * 6.5, 5.5, 0, TAU); g.fill(); }
    g.fillStyle = "rgba(0,0,0,0.08)";
    g.beginPath(); g.arc(1, 2, 5, 0, TAU); g.fill();
    g.fillStyle = "#ffcf4a";
    g.beginPath(); g.arc(0, 0, 4, 0, TAU); g.fill();
    this.fsprites[c] = cv;
    return cv;
  }

  drawFlowers(ctx, gm, time, view) {
    const w = gm.world;
    const stems = this.cam.z > 22;
    if (stems) { ctx.strokeStyle = "rgba(70,130,70,0.8)"; ctx.lineWidth = 0.025; ctx.beginPath(); }
    const draw = [];
    for (const f of this.flowers) {
      if (f.x < view.x0 || f.x > view.x1 || f.y < view.y0 || f.y > view.y1) continue;
      if (w.d[f.i] > 0.02 || w.t[f.i] !== T.GRASS || Math.abs(w.g[f.i] - f.g0) > 0.2) continue;
      const sway = Math.sin(time * 1.8 + f.ph + f.x * 0.4) * 0.05;
      if (stems) { ctx.moveTo(f.x, f.y); ctx.quadraticCurveTo(f.x + sway * 0.5, f.y - 0.1, f.x + sway, f.y - 0.18); }
      draw.push(f, sway);
    }
    if (stems) ctx.stroke();
    for (let k = 0; k < draw.length; k += 2) {
      const f = draw[k], sway = draw[k + 1];
      const s = 0.2 * f.s;
      ctx.drawImage(this.flowerSprite(f.c), f.x + sway - s, f.y - 0.2 - s, s * 2, s * 2);
    }
  }

  drawBush(ctx, gm, b, time) {
    const w = gm.world;
    if (w.d[b.i] > 0.15 || Math.abs(w.g[b.i] - b.g0) > 0.35 || (b.kind !== "boulder" && w.t[b.i] !== T.GRASS)) return;
    const { x, y, s } = b;
    ctx.fillStyle = "rgba(40,50,60,0.2)";
    ctx.beginPath(); ctx.ellipse(x + 0.15 * s, y + 0.05, 0.45 * s, 0.18 * s, 0, 0, TAU); ctx.fill();
    if (b.kind === "boulder") {
      ctx.fillStyle = this.region === 1 ? "#8a7c78" : "#c8beb4";
      ctx.beginPath(); ctx.ellipse(x, y - 0.15 * s, 0.38 * s, 0.28 * s, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ctx.beginPath(); ctx.ellipse(x - 0.1 * s, y - 0.25 * s, 0.15 * s, 0.08 * s, -0.4, 0, TAU); ctx.fill();
      return;
    }
    const sway = Math.sin(time * 1.2 + b.ph) * 0.03;
    if (b.kind === "palm") {
      ctx.strokeStyle = "#9b7653"; ctx.lineWidth = 0.1 * s; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 0.15 * s, y - 0.5 * s, x + 0.1 * s + sway, y - 0.95 * s); ctx.stroke();
      const tx = x + 0.1 * s + sway, ty = y - 0.95 * s;
      ctx.strokeStyle = "#5fae7b"; ctx.lineWidth = 0.09 * s;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + b.ph + sway * 3;
        ctx.beginPath(); ctx.moveTo(tx, ty);
        ctx.quadraticCurveTo(tx + Math.cos(a) * 0.35 * s, ty + Math.sin(a) * 0.2 * s - 0.15 * s, tx + Math.cos(a) * 0.55 * s, ty + Math.sin(a) * 0.3 * s + 0.05 * s);
        ctx.stroke();
      }
      ctx.lineCap = "butt";
      return;
    }
    if (b.kind === "tree") {
      ctx.fillStyle = "#a07a5a";
      ctx.fillRect(x - 0.05 * s, y - 0.4 * s, 0.1 * s, 0.4 * s);
      const hue = 95 + b.hue * 40;
      for (const [ox, oy, r, l] of [[-0.18, -0.55, 0.3, 46], [0.18, -0.58, 0.3, 44], [0, -0.8, 0.34, 52], [0, -0.55, 0.28, 40]]) {
        ctx.fillStyle = hsl(hue, 45, l);
        ctx.beginPath(); ctx.arc(x + (ox + sway) * s, y + oy * s, r * s, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.beginPath(); ctx.arc(x - 0.08 * s, y - 0.9 * s, 0.1 * s, 0, TAU); ctx.fill();
      if (b.hue > 0.6) { ctx.fillStyle = "#ff8a8a"; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x + (k - 1) * 0.15 * s, y - (0.6 + (k % 2) * 0.15) * s, 0.04 * s, 0, TAU); ctx.fill(); } }
      return;
    }
    const hue = 100 + b.hue * 30;
    for (const [ox, oy, r, l] of [[-0.2, -0.12, 0.22, 42], [0.2, -0.12, 0.22, 40], [0, -0.25, 0.26, 50]]) {
      ctx.fillStyle = hsl(hue, 42, l);
      ctx.beginPath(); ctx.arc(x + (ox + sway) * s, y + oy * s, r * s, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath(); ctx.arc(x - 0.05 * s, y - 0.36 * s, 0.08 * s, 0, TAU); ctx.fill();
  }

  // Pipes and pump lines drawn on the ground before the objects.
  drawStructures(ctx, gm, time, layer) {
    if (layer !== "under") return;
    for (const o of gm.things) {
      if (o.kind !== "pipe" && o.kind !== "pump") continue;
      const ax = o.ax + 0.5, ay = o.ay + 0.5, bx = o.bx + 0.5, by = o.by + 0.5;
      const age = clamp((gm.t - o.born) / 0.5, 0, 1);
      const ex = lerp(ax, bx, age), ey = lerp(ay, by, age);
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(60,50,70,0.25)"; ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = o.kind === "pump" ? "rgba(255,190,120,0.9)" : "rgba(200,210,225,0.9)";
      ctx.lineWidth = 0.14;
      ctx.setLineDash([0.18, 0.14]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.setLineDash([]);
      // flow beads
      const f = o.sim.flow || 0;
      if (Math.abs(f) > 0.02 && age >= 1) {
        const len = Math.hypot(bx - ax, by - ay);
        const n = Math.max(2, Math.floor(len / 0.8));
        const sp = clamp(Math.abs(f), 0.2, 2.5) * 0.6;
        const w = gm.world;
        const src = f > 0 ? o.sim.a : o.sim.b;
        const col = w.fl[src] > 0.4 ? "255,140,60" : w.fh[src] > 0.4 ? "255,200,80" : w.fm[src] > 0.4 ? "170,130,90" : "140,220,255";
        for (let k = 0; k < n; k++) {
          let u = ((k / n + time * sp / len) % 1);
          if (f < 0) u = 1 - u;
          ctx.fillStyle = `rgba(${col},0.95)`;
          ctx.beginPath(); ctx.arc(lerp(ax, bx, u), lerp(ay, by, u), 0.08, 0, TAU); ctx.fill();
        }
      }
      ctx.lineCap = "butt";
    }
  }

  pop(gm, o) {
    const age = gm.t - o.born;
    if (o.prebuilt || age > 0.6) return 1;
    const t = clamp(age / 0.45, 0, 1);
    return 1 + Math.sin(t * Math.PI) * 0.35 - (1 - t) * 1;
  }

  drawThing(ctx, gm, o, time) {
    const x = o.x + 0.5, y = o.y + 0.5;
    const s = Math.max(0.01, this.pop(gm, o));
    const w = gm.world;
    switch (o.kind) {
      case "house": case "bakery": return this.drawHouse(ctx, gm, o, time, s);
      case "spring": case "mud": {
        const mud = o.kind === "mud";
        ctx.fillStyle = "rgba(0,0,0,0.15)";
        ctx.beginPath(); ctx.ellipse(x, y + 0.12, 0.48, 0.3, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = mud ? "#9c8a78" : "#cfd6dc";
        for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * 0.36, y + Math.sin(a) * 0.24, 0.13, 0.1, 0, 0, TAU); ctx.fill(); }
        ctx.fillStyle = mud ? "#8a6a48" : "#6fd0ee";
        ctx.beginPath(); ctx.ellipse(x, y, 0.27, 0.17, 0, 0, TAU); ctx.fill();
        for (let k = 0; k < 3; k++) {
          const t = (time * 0.9 + k / 3) % 1;
          ctx.strokeStyle = `rgba(255,255,255,${(1 - t) * 0.8})`; ctx.lineWidth = 0.04;
          ctx.beginPath(); ctx.ellipse(x, y, 0.08 + t * 0.4, (0.08 + t * 0.4) * 0.6, 0, 0, TAU); ctx.stroke();
        }
        const bub = (time * 2.3) % 1;
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        ctx.beginPath(); ctx.arc(x + Math.sin(time * 5) * 0.06, y - bub * 0.25, 0.05 * (1 - bub) + 0.02, 0, TAU); ctx.fill();
        return;
      }
      case "sink": {
        const f = o.sim.flow || 0;
        ctx.fillStyle = "#4b4152";
        ctx.beginPath(); ctx.ellipse(x, y, 0.42, 0.3, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#2a2230";
        ctx.beginPath(); ctx.ellipse(x, y + 0.03, 0.3, 0.2, 0, 0, TAU); ctx.fill();
        if (f > 0.05) {
          ctx.strokeStyle = "rgba(190,235,255,0.7)"; ctx.lineWidth = 0.035;
          for (let k = 0; k < 3; k++) {
            const a0 = time * 4 + k * 2.1;
            ctx.beginPath(); ctx.ellipse(x, y + 0.03, 0.26 - k * 0.06, 0.17 - k * 0.04, 0, a0, a0 + 2); ctx.stroke();
          }
        }
        return;
      }
      case "hive": {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath(); ctx.ellipse(x + 0.08, y + 0.2, 0.42, 0.18, 0, 0, TAU); ctx.fill();
        for (let k = 0; k < 4; k++) {
          const ww = 0.42 - k * 0.07;
          ctx.fillStyle = k % 2 ? "#f3c35b" : "#e8ac3f";
          ctx.beginPath(); ctx.ellipse(x, y + 0.1 - k * 0.17, ww, 0.13, 0, 0, TAU); ctx.fill();
        }
        ctx.fillStyle = "#e8ac3f";
        ctx.beginPath(); ctx.arc(x, y - 0.48, 0.1, 0, TAU); ctx.fill();
        ctx.fillStyle = "#6a4423";
        ctx.beginPath(); ctx.ellipse(x, y + 0.08, 0.09, 0.07, 0, 0, TAU); ctx.fill();
        for (let k = 0; k < 4; k++) {
          const a = time * (1.5 + k * 0.3) + k * 1.7;
          const bx = x + Math.cos(a) * (0.55 + 0.1 * Math.sin(time * 3 + k)), by = y - 0.3 + Math.sin(a * 1.3) * 0.35;
          ctx.fillStyle = "#3b2f2a";
          ctx.beginPath(); ctx.ellipse(bx, by, 0.05, 0.035, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = "#ffd84a";
          ctx.fillRect(bx - 0.015, by - 0.035, 0.03, 0.07);
          ctx.fillStyle = "rgba(255,255,255,0.7)";
          ctx.beginPath(); ctx.ellipse(bx, by - 0.04, 0.035, 0.02, Math.sin(time * 40 + k), 0, TAU); ctx.fill();
        }
        return;
      }
      case "vent": {
        const on = !o.sim.off && !(o.sim.cap && o.sim.left <= 0);
        ctx.fillStyle = "#5b4d55";
        ctx.beginPath(); ctx.ellipse(x, y, 0.5, 0.34, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#3a2f38";
        ctx.beginPath(); ctx.ellipse(x, y + 0.02, 0.32, 0.2, 0, 0, TAU); ctx.fill();
        const glow = on ? 0.7 + 0.3 * Math.sin(time * 5) : 0.25 + 0.1 * Math.sin(time * 2);
        ctx.fillStyle = `rgba(255,${on ? 120 : 90},40,${glow})`;
        ctx.beginPath(); ctx.ellipse(x, y + 0.02, 0.22, 0.13, 0, 0, TAU); ctx.fill();
        if (Math.random() < (on ? 0.25 : 0.05)) this.burst(on ? "ember" : "smoke", x, y, 1);
        if (Math.random() < 0.06) this.burst("smoke", x, y - 0.1, 1);
        return;
      }
      case "reservoir": {
        const sim = o.sim;
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath(); ctx.ellipse(x + 0.1, y + 0.3, 0.55, 0.2, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#b07a4e";
        ctx.fillRect(x - 0.45, y - 0.7, 0.9, 0.95);
        const lvl = sim.left / sim.cap;
        ctx.fillStyle = "#6fd0ee";
        ctx.fillRect(x - 0.38, y + 0.18 - 0.82 * lvl, 0.76, 0.82 * lvl);
        ctx.strokeStyle = "#7a4f31"; ctx.lineWidth = 0.06;
        for (const yy of [-0.5, -0.1, 0.18]) { ctx.beginPath(); ctx.moveTo(x - 0.47, y + yy); ctx.lineTo(x + 0.47, y + yy); ctx.stroke(); }
        ctx.fillStyle = sim.open ? "#7ee08a" : "#ff8fa3";
        ctx.beginPath(); ctx.arc(x + 0.38, y + 0.1, 0.1, 0, TAU); ctx.fill();
        return;
      }
      case "straw": {
        const wet = o.wetCell >= 0 && o.wetCell != null;
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.beginPath(); ctx.ellipse(0.1, 0.1, 0.2, 0.08, 0, 0, TAU); ctx.fill();
        ctx.lineCap = "round";
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 0.16;
        ctx.beginPath(); ctx.moveTo(0, 0.1); ctx.lineTo(0, -0.7); ctx.quadraticCurveTo(0, -0.95, 0.25, -0.95); ctx.stroke();
        ctx.strokeStyle = "#ff7fa6"; ctx.lineWidth = 0.16; ctx.setLineDash([0.12, 0.12]);
        ctx.beginPath(); ctx.moveTo(0, 0.1); ctx.lineTo(0, -0.7); ctx.quadraticCurveTo(0, -0.95, 0.25, -0.95); ctx.stroke();
        ctx.setLineDash([]); ctx.lineCap = "butt";
        if (wet) { ctx.strokeStyle = `rgba(150,230,255,${0.5 + 0.3 * Math.sin(time * 4)})`; ctx.lineWidth = 0.04; ctx.beginPath(); ctx.ellipse(0, 0.1, 0.3, 0.15, 0, 0, TAU); ctx.stroke(); }
        ctx.restore();
        return;
      }
      case "filter": {
        const work = o.sim.work || 0;
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath(); ctx.ellipse(0.06, 0.2, 0.42, 0.16, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = "#d9b98a";
        ctx.beginPath(); ctx.ellipse(0, 0, 0.36, 0.3, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#a9875d"; ctx.lineWidth = 0.035;
        for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * 0.12, -0.28); ctx.lineTo(k * 0.12, 0.28); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-0.34, k * 0.1); ctx.lineTo(0.34, k * 0.1); ctx.stroke(); }
        ctx.rotate(time * (0.5 + work * 3));
        ctx.fillStyle = "#7fcf8a";
        for (let k = 0; k < 3; k++) { ctx.rotate(TAU / 3); ctx.beginPath(); ctx.ellipse(0.16, 0, 0.14, 0.06, 0, 0, TAU); ctx.fill(); }
        ctx.restore();
        if (work > 0.05 && Math.random() < 0.15) this.spawn({ k: "spark", x: x + (Math.random() - 0.5) * 0.6, y: y + (Math.random() - 0.5) * 0.4, vx: 0, vy: -0.4, life: 0.6, t: 0, s: 0.05, c: "rgba(200,250,255," });
        return;
      }
      case "gate": {
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.fillRect(-0.5, 0.15, 1.05, 0.14);
        ctx.fillStyle = "#8d6a4c";
        ctx.fillRect(-0.5, -0.65, 0.14, 0.85); ctx.fillRect(0.36, -0.65, 0.14, 0.85);
        ctx.fillStyle = "#6f523b"; ctx.fillRect(-0.52, -0.72, 1.04, 0.12);
        const lift = o.open ? -0.5 : 0;
        o.anim = lerp(o.anim ?? lift, lift, 0.2);
        ctx.fillStyle = "#c79b6e";
        ctx.fillRect(-0.36, -0.42 + o.anim, 0.72, 0.6);
        ctx.strokeStyle = "#9c7550"; ctx.lineWidth = 0.04;
        for (const yy of [-0.25, -0.05]) { ctx.beginPath(); ctx.moveTo(-0.36, yy + o.anim); ctx.lineTo(0.36, yy + o.anim); ctx.stroke(); }
        ctx.fillStyle = o.open ? "#7ee08a" : "#ff8fa3";
        ctx.beginPath(); ctx.arc(0, -0.85, 0.09, 0, TAU); ctx.fill();
        ctx.restore();
        return;
      }
      case "sponge": {
        const sim = o.sim, fill = sim.held / sim.cap;
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        ctx.fillStyle = "rgba(0,0,0,0.2)";
        ctx.beginPath(); ctx.ellipse(0.1, 0.15, 0.45, 0.17, 0, 0, TAU); ctx.fill();
        const sq = 1 + Math.sin(time * 6) * 0.03 * (sim.soak > 0.05 ? 1 : 0);
        ctx.scale(1 / sq, sq);
        ctx.fillStyle = "#ffe07a";
        ctx.beginPath(); ctx.roundRect(-0.34, -1.0, 0.68, 1.12, 0.14); ctx.fill();
        ctx.fillStyle = `rgba(80,170,230,${0.25 + fill * 0.55})`;
        ctx.beginPath(); ctx.roundRect(-0.34, 0.12 - 1.12 * fill, 0.68, 1.12 * fill, 0.14); ctx.fill();
        ctx.fillStyle = "rgba(200,150,40,0.55)";
        for (const [hx, hy, r] of [[-0.15, -0.8, 0.07], [0.12, -0.6, 0.06], [-0.1, -0.35, 0.08], [0.15, -0.15, 0.05], [-0.18, -0.05, 0.05], [0.05, -0.9, 0.04]]) { ctx.beginPath(); ctx.arc(hx, hy, r, 0, TAU); ctx.fill(); }
        ctx.restore();
        if (sim.held > 1 && Math.random() < 0.05) this.spawn({ k: "puff", x: x + (Math.random() - 0.5) * 0.4, y: y - 1, vx: 0, vy: -0.4, life: 1.2, t: 0, s: 0.12, c: "rgba(255,255,255," });
        return;
      }
      case "pipe": case "pump": {
        for (const [ex, ey, out] of [[o.ax, o.ay, false], [o.bx, o.by, true]]) {
          const px = ex + 0.5, py = ey + 0.5;
          ctx.save(); ctx.translate(px, py); ctx.scale(s, s);
          ctx.fillStyle = "rgba(0,0,0,0.2)";
          ctx.beginPath(); ctx.ellipse(0.05, 0.12, 0.3, 0.12, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = o.kind === "pump" ? "#e9895f" : "#9fb3c8";
          ctx.beginPath(); ctx.ellipse(0, 0, 0.28, 0.2, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = "#3d3a4a";
          ctx.beginPath(); ctx.ellipse(0, -0.02, 0.15, 0.1, 0, 0, TAU); ctx.fill();
          if (o.kind === "pump" && !out) {
            ctx.translate(0, -0.45);
            ctx.fillStyle = "#f4a77d";
            ctx.beginPath(); ctx.roundRect(-0.22, -0.2, 0.44, 0.38, 0.08); ctx.fill();
            ctx.rotate(time * (1 + (o.sim.flow || 0) * 6));
            ctx.strokeStyle = "#7b4d3a"; ctx.lineWidth = 0.05;
            for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0.16, 0); ctx.stroke(); }
            ctx.fillStyle = "#7b4d3a"; ctx.beginPath(); ctx.arc(0, 0, 0.05, 0, TAU); ctx.fill();
          }
          ctx.restore();
          if (out && Math.abs(o.sim.flow || 0) > 0.05 && Math.random() < 0.2) {
            const sw = gm.world;
            const i = ey * gm.W + ex;
            if (sw.fl[i] < 0.3) this.burst("splash", px, py, 1);
          }
        }
        return;
      }
      default: break;
    }
    void w;
  }

  drawHouse(ctx, gm, h, time, s) {
    const x = h.x + 0.5, y = h.y + 0.6;
    const bakery = h.kind === "bakery";
    const L = this.light(gm);
    const shake = h.flood > 0.5 ? Math.sin(time * 30) * 0.02 * Math.min(1, h.flood / 3) : 0;
    ctx.save();
    ctx.translate(x + shake, y);
    ctx.scale(s, s);
    const sc = bakery ? 1.6 : 1.3;
    ctx.scale(sc, sc);
    ctx.fillStyle = "rgba(40,40,70,0.22)";
    ctx.beginPath(); ctx.ellipse(0.12, 0.12, 0.55, 0.2, 0, 0, TAU); ctx.fill();
    // walls
    ctx.fillStyle = bakery ? "#fff1dc" : "#fff6ea";
    ctx.beginPath(); ctx.roundRect(-0.38, -0.45, 0.76, 0.58, 0.12); ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.06)";
    ctx.fillRect(0.1, -0.45, 0.28, 0.58);
    // roof
    const roof = bakery ? "#e58f6b" : hsl(h.hue, 62, 70);
    const roofD = bakery ? "#c46f50" : hsl(h.hue, 50, 58);
    ctx.fillStyle = roofD;
    ctx.beginPath(); ctx.ellipse(0, -0.45, 0.52, 0.42, 0, Math.PI, TAU); ctx.fill();
    ctx.fillStyle = roof;
    ctx.beginPath(); ctx.ellipse(-0.03, -0.48, 0.46, 0.38, 0, Math.PI, TAU); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath(); ctx.ellipse(-0.17, -0.68, 0.14, 0.07, -0.5, 0, TAU); ctx.fill();
    if (bakery) {
      ctx.fillStyle = "#b9876a"; ctx.fillRect(0.18, -0.98, 0.12, 0.3);
      if (Math.random() < 0.05) this.burst("smoke", x + 0.3, y - 1.2, 1);
    }
    // door + window
    ctx.fillStyle = "#b98a64";
    ctx.beginPath(); ctx.roundRect(-0.1, -0.18, 0.2, 0.31, [0.1, 0.1, 0, 0]); ctx.fill();
    const lit = L.dark > 0.05;
    ctx.fillStyle = lit ? `rgba(255,214,120,${0.6 + L.dark * 0.4})` : "#a9dcf0";
    ctx.beginPath(); ctx.arc(0.23, -0.2, 0.07, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(-0.23, -0.2, 0.07, 0, TAU); ctx.fill();
    if (bakery) {
      ctx.fillStyle = "#e8b26a";
      ctx.beginPath(); ctx.ellipse(0, -0.88, 0.16, 0.09, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = "#b8803d"; ctx.lineWidth = 0.025;
      for (const k of [-0.07, 0, 0.07]) { ctx.beginPath(); ctx.moveTo(k - 0.02, -0.93); ctx.lineTo(k + 0.02, -0.84); ctx.stroke(); }
    }
    ctx.restore();
    if (h.soggy && Math.random() < 0.15) this.burst("splash", x, y, 1);
    if (h.flood > 0.3 && gm.world.fl[h.y * gm.W + h.x] > 0.2 && Math.random() < 0.4) this.burst("ember", x, y - 0.2, 1);
  }

  drawPud(ctx, gm, p, time) {
    const bob = p.moving ? Math.abs(Math.sin(p.phase * 9)) * 0.12 : Math.sin(p.phase * 2.4) * 0.02;
    const sq = p.moving ? 1 + Math.sin(p.phase * 18) * 0.08 : 1 + Math.sin(p.phase * 2.4) * 0.03;
    const cheer = p.cheer > 0 ? Math.abs(Math.sin(p.cheer * 10)) * 0.2 : 0;
    const swim = p.inLiquid > 0.12;
    const s = 0.36 * p.size;
    const x = p.x, y = p.y - (swim ? 0 : bob + cheer);
    ctx.save();
    ctx.globalAlpha = p.alpha ?? 1;
    if (!swim) {
      ctx.fillStyle = "rgba(40,40,70,0.22)";
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 0.04, s * 0.9, s * 0.3, 0, 0, TAU); ctx.fill();
    }
    ctx.translate(x, y);
    ctx.scale(p.face, 1);
    ctx.scale(1 / sq, sq);
    const sad = !p.happy;
    const hue = p.hue;
    const grd = ctx.createRadialGradient(-s * 0.3, -s * 1.1, s * 0.1, 0, -s * 0.6, s * 1.2);
    grd.addColorStop(0, hsl(hue, 85, 86));
    grd.addColorStop(1, hsl(hue, 62, sad ? 58 : 66));
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(-s, 0);
    ctx.bezierCurveTo(-s * 1.05, -s * 0.9, -s * 0.55, -s * 1.55, 0, -s * 1.55);
    ctx.bezierCurveTo(s * 0.55, -s * 1.55, s * 1.05, -s * 0.9, s, 0);
    ctx.quadraticCurveTo(0, s * 0.22, -s, 0);
    ctx.fill();
    // shine
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath(); ctx.ellipse(-s * 0.45, -s * 1.12, s * 0.16, s * 0.1, -0.6, 0, TAU); ctx.fill();
    // arm wave
    if (p.wave > 0 || p.cheer > 0) {
      const a = Math.sin(time * 18) * 0.5;
      ctx.strokeStyle = hsl(hue, 62, 62); ctx.lineWidth = s * 0.22; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(s * 0.8, -s * 0.6); ctx.lineTo(s * 1.2 + Math.cos(a) * s * 0.2, -s * 1.15 + Math.sin(a) * s * 0.2); ctx.stroke();
      ctx.lineCap = "butt";
    }
    // eyes
    const blink = Math.sin(p.phase * 0.9 + p.id) > 0.985;
    const ey = -s * 0.8, ex = s * 0.32;
    for (const sx of [-1, 1]) {
      const cx = sx * ex + s * 0.1;
      if (blink) { ctx.strokeStyle = "#3b3048"; ctx.lineWidth = s * 0.08; ctx.beginPath(); ctx.moveTo(cx - s * 0.12, ey); ctx.lineTo(cx + s * 0.12, ey); ctx.stroke(); continue; }
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.ellipse(cx, ey, s * 0.17, s * 0.21, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#3b3048";
      ctx.beginPath(); ctx.arc(cx + s * 0.05, ey + s * 0.04, s * 0.1, 0, TAU); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(cx + s * 0.08, ey - s * 0.01, s * 0.035, 0, TAU); ctx.fill();
      if (sad) { ctx.strokeStyle = "#3b3048"; ctx.lineWidth = s * 0.06; ctx.beginPath(); ctx.moveTo(cx - s * 0.15 * sx * -1, ey - s * 0.3); ctx.lineTo(cx + s * 0.12 * sx * -1, ey - s * 0.22); ctx.stroke(); }
    }
    // cheeks + mouth
    ctx.fillStyle = "rgba(255,120,150,0.45)";
    ctx.beginPath(); ctx.ellipse(-s * 0.42, -s * 0.5, s * 0.12, s * 0.07, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(s * 0.62, -s * 0.5, s * 0.12, s * 0.07, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#3b3048"; ctx.lineWidth = s * 0.07; ctx.lineCap = "round";
    ctx.beginPath();
    if (p.state === "drink" || p.state === "eat") { ctx.ellipse(s * 0.1, -s * 0.45, s * 0.07, s * 0.06 + Math.abs(Math.sin(time * 8)) * s * 0.04, 0, 0, TAU); ctx.stroke(); }
    else if (sad) ctx.arc(s * 0.1, -s * 0.32, s * 0.14, Math.PI * 1.15, Math.PI * 1.85);
    else ctx.arc(s * 0.1, -s * 0.55, s * 0.15, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.lineCap = "butt";
    ctx.restore();
    // swimming ring
    if (swim) {
      ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 0.035;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, s * 1.2 + Math.sin(time * 5) * 0.03, s * 0.4, 0, 0, TAU); ctx.stroke();
    }
    if ((p.state === "drink" || p.state === "eat") && Math.random() < 0.04) this.burst("heart", p.x, p.y - s, 1);
    // need bubble
    if (!p.happy && p.state !== "leave" && (p.mood !== "Thirsty" || p.thirst < 0.5 || !p.home?.drink)) this.drawBubble(ctx, p.x, p.y - s * 1.9 - 0.35, p.mood, time + p.id);
  }

  drawBubble(ctx, x, y, mood, time) {
    const by = y + Math.sin(time * 3) * 0.04;
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.strokeStyle = "rgba(80,70,110,0.35)"; ctx.lineWidth = 0.03;
    ctx.beginPath(); ctx.ellipse(x, by, 0.27, 0.22, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 0.06, by + 0.18); ctx.lineTo(x, by + 0.3); ctx.lineTo(x + 0.06, by + 0.18); ctx.fill();
    ctx.save(); ctx.translate(x, by);
    if (mood === "Thirsty") {
      ctx.fillStyle = "#4fb6ee";
      ctx.beginPath(); ctx.moveTo(0, -0.14); ctx.bezierCurveTo(0.1, -0.02, 0.1, 0.1, 0, 0.1); ctx.bezierCurveTo(-0.1, 0.1, -0.1, -0.02, 0, -0.14); ctx.fill();
    } else if (mood === "Hungry") {
      ctx.fillStyle = "#e8a23a";
      ctx.beginPath(); ctx.ellipse(0, 0.02, 0.11, 0.09, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#c27a28"; ctx.fillRect(-0.08, -0.1, 0.16, 0.04);
    } else if (mood === "Soggy") {
      ctx.strokeStyle = "#4fb6ee"; ctx.lineWidth = 0.035;
      for (const k of [-0.05, 0.05]) { ctx.beginPath(); ctx.moveTo(-0.12, k); ctx.quadraticCurveTo(-0.06, k - 0.05, 0, k); ctx.quadraticCurveTo(0.06, k + 0.05, 0.12, k); ctx.stroke(); }
    } else if (mood === "Too hot") {
      ctx.fillStyle = "#ff7a3a";
      ctx.beginPath(); ctx.moveTo(0, -0.13); ctx.quadraticCurveTo(0.12, 0, 0.05, 0.1); ctx.quadraticCurveTo(0, 0.04, -0.05, 0.1); ctx.quadraticCurveTo(-0.12, 0, 0, -0.13); ctx.fill();
    } else {
      ctx.fillStyle = "#998aa8"; ctx.font = "800 0.22px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("?", 0, 0.01);
    }
    ctx.restore();
  }

  drawLantern(ctx, l, time) {
    const x = l.x + 0.5, y = l.y + 0.6;
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath(); ctx.ellipse(x + 0.05, y + 0.05, 0.14, 0.06, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#7a5a44"; ctx.lineWidth = 0.05;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 0.9); ctx.lineTo(x + 0.18, y - 0.9); ctx.stroke();
    const sw = Math.sin(time * 2 + l.x) * 0.05;
    ctx.fillStyle = l.lit ? "#ffcf6b" : "#f2c1a8";
    ctx.beginPath(); ctx.ellipse(x + 0.18 + sw, y - 0.72, 0.11, 0.14, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = l.lit ? "#e9805a" : "#c99c88";
    ctx.fillRect(x + 0.1 + sw, y - 0.87, 0.16, 0.03); ctx.fillRect(x + 0.1 + sw, y - 0.6, 0.16, 0.03);
  }

  drawJar(ctx, gm, j, time) {
    const x = j.x + 0.5, y = j.y + 0.6;
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath(); ctx.ellipse(x + 0.1, y + 0.05, 0.45, 0.16, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#e9b98f";
    ctx.beginPath(); ctx.moveTo(x - 0.3, y - 0.75); ctx.bezierCurveTo(x - 0.55, y - 0.5, x - 0.5, y, x - 0.2, y); ctx.lineTo(x + 0.2, y); ctx.bezierCurveTo(x + 0.5, y, x + 0.55, y - 0.5, x + 0.3, y - 0.75); ctx.closePath(); ctx.fill();
    const goal = gm.goals.find((g) => g.type === "deliver");
    const frac = clamp(j.amount / (goal ? goal.amount : 15), 0, 1);
    ctx.save();
    ctx.beginPath(); ctx.moveTo(x - 0.3, y - 0.75); ctx.bezierCurveTo(x - 0.55, y - 0.5, x - 0.5, y, x - 0.2, y); ctx.lineTo(x + 0.2, y); ctx.bezierCurveTo(x + 0.5, y, x + 0.55, y - 0.5, x + 0.3, y - 0.75); ctx.closePath(); ctx.clip();
    ctx.fillStyle = "#f7b733";
    const top = y - 0.72 * frac;
    ctx.fillRect(x - 0.6, top + Math.sin(time * 3) * 0.01, 1.2, 1);
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillRect(x - 0.6, top, 1.2, 0.03);
    ctx.restore();
    ctx.fillStyle = "#c98e62";
    ctx.beginPath(); ctx.ellipse(x, y - 0.75, 0.32, 0.08, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#fff6e6";
    ctx.beginPath(); ctx.roundRect(x - 0.17, y - 0.45, 0.34, 0.2, 0.05); ctx.fill();
    ctx.fillStyle = "#e89a3c"; ctx.font = "800 0.15px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("HONEY", x, y - 0.345);
    if (j.glow > 0.02 && Math.random() < 0.2) this.burst("spark", x, y - 0.8, 1);
  }

  drawGauge(ctx, gm, g, time) {
    const x = g.x + 0.5, y = g.y + 0.5;
    const w = gm.world, i = g.y * gm.W + g.x;
    const goal = gm.goals.find((q) => q.type === "fill");
    const surf = w.g[i] + w.d[i];
    const base = g.floor ?? gm.g0[i];
    const top = g.line + 0.5;
    const k = 0.9; // world units of pole per height unit
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath(); ctx.ellipse(x + 0.1, y + 0.1, 0.18, 0.07, 0, 0, TAU); ctx.fill();
    const poleH = (top - base) * k;
    ctx.fillStyle = "#fff8ee";
    ctx.beginPath(); ctx.roundRect(x - 0.08, y - poleH, 0.16, poleH + 0.05, 0.05); ctx.fill();
    ctx.strokeStyle = "rgba(120,100,140,0.6)"; ctx.lineWidth = 0.02;
    for (let h = Math.ceil(base * 2) / 2; h < top; h += 0.5) { const yy = y - (h - base) * k; ctx.beginPath(); ctx.moveTo(x - 0.08, yy); ctx.lineTo(x + 0.02, yy); ctx.stroke(); }
    const ly = y - (g.line - base) * k;
    const done = goal && goal.done;
    ctx.fillStyle = done ? "#7ee08a" : "#ff6f91";
    ctx.beginPath(); ctx.moveTo(x + 0.08, ly - 0.08); ctx.lineTo(x + 0.4 + Math.sin(time * 3) * 0.03, ly - 0.03); ctx.lineTo(x + 0.08, ly + 0.03); ctx.fill();
    ctx.fillRect(x - 0.14, ly - 0.02, 0.28, 0.04);
    const wy = y - clamp(surf - base, 0, top - base) * k;
    ctx.fillStyle = "rgba(80,180,240,0.9)";
    ctx.beginPath(); ctx.roundRect(x - 0.05, wy, 0.1, Math.max(0, y - wy), 0.03); ctx.fill();
  }

  drawClouds(ctx, gm, time, dt) {
    for (const cl of gm.world.clouds) {
      if (!cl.active) continue;
      const k = cl.k;
      // rain streaks
      const n = Math.floor(cl.r * cl.r * 0.8 * k);
      ctx.strokeStyle = "rgba(200,225,255,0.55)"; ctx.lineWidth = 0.03;
      ctx.beginPath();
      for (let q = 0; q < n; q++) {
        const a = hash(q, 7) * TAU, r = Math.sqrt(hash(q, 9)) * cl.r * 0.9;
        const ph = (time * 2.5 + hash(q, 11)) % 1;
        const rx = cl.cx + Math.cos(a) * r, ry = cl.cy + Math.sin(a) * r * 0.8 - 2.5 + ph * 2.5;
        ctx.moveTo(rx, ry); ctx.lineTo(rx - 0.05, ry + 0.35);
        if (ph > 0.93 && Math.random() < 0.3) this.spawn({ k: "ring", x: rx, y: ry + 0.4, vx: 0, vy: 0, life: 0.4, t: 0, s: 0.2, c: "rgba(230,245,255," });
      }
      ctx.stroke();
      // cloud body
      const cx = cl.cx, cy = cl.cy - 3.2;
      ctx.globalAlpha = 0.9 * k;
      ctx.fillStyle = "rgba(120,130,160,0.35)";
      ctx.beginPath(); ctx.ellipse(cx, cy + 0.9, cl.r * 0.95, cl.r * 0.35, 0, 0, TAU); ctx.fill();
      for (const [ox, oy, r, c] of [[-0.55, 0.2, 0.42, "#d9dcee"], [0.5, 0.25, 0.44, "#d4d8ea"], [0, -0.15, 0.55, "#eef0fa"], [-0.25, 0.05, 0.4, "#f6f7ff"], [0.3, 0, 0.38, "#f2f3fd"]]) {
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(cx + ox * cl.r + Math.sin(time + ox * 5) * 0.1, cy + oy * cl.r * 0.7, r * cl.r * 0.7, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    void dt;
  }

  drawParticles(ctx, layer) {
    for (const p of this.particles) {
      const a = clamp(1 - p.t / p.life, 0, 1);
      const high = p.k === "puff" || p.k === "heart" || p.k === "ember" || p.k === "spark";
      if ((layer === "high") !== high) continue;
      if (p.k === "drop") {
        ctx.fillStyle = p.c + a + ")";
        ctx.beginPath(); ctx.arc(p.x, p.y - p.z * 0.25, p.s, 0, TAU); ctx.fill();
      } else if (p.k === "dust") {
        ctx.fillStyle = p.c + a * 0.7 + ")";
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (1 + p.t), 0, TAU); ctx.fill();
      } else if (p.k === "puff") {
        ctx.fillStyle = p.c + a * 0.55 + ")";
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (1 + p.t * 0.8), 0, TAU); ctx.fill();
      } else if (p.k === "ring") {
        ctx.strokeStyle = p.c + a * 0.8 + ")"; ctx.lineWidth = 0.025;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, p.s * (0.3 + p.t * 2), p.s * (0.15 + p.t), 0, 0, TAU); ctx.stroke();
      } else if (p.k === "heart") {
        ctx.fillStyle = p.c + a + ")";
        const s = p.s;
        ctx.beginPath(); ctx.moveTo(p.x, p.y + s * 0.6);
        ctx.bezierCurveTo(p.x - s * 1.2, p.y - s * 0.2, p.x - s * 0.5, p.y - s, p.x, p.y - s * 0.4);
        ctx.bezierCurveTo(p.x + s * 0.5, p.y - s, p.x + s * 1.2, p.y - s * 0.2, p.x, p.y + s * 0.6);
        ctx.fill();
      } else {
        ctx.fillStyle = p.c + a + ")";
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, TAU); ctx.fill();
      }
    }
  }

  drawUI(ctx, gm, ui, time) {
    if (!ui.hover || ui.hidden) return;
    const { x, y } = ui.hover;
    const tool = ui.tool;
    if (tool === "dig" || tool === "raise") {
      const cx = Math.floor(x) + 0.5, cy = Math.floor(y) + 0.5;
      ctx.strokeStyle = tool === "dig" ? "rgba(140,80,40,0.9)" : "rgba(255,255,255,0.95)";
      ctx.lineWidth = 0.06;
      ctx.setLineDash([0.15, 0.1]); ctx.lineDashOffset = time * 0.5;
      ctx.beginPath(); ctx.arc(cx, cy, 1.25, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = tool === "dig" ? "rgba(120,70,40,0.15)" : "rgba(255,255,255,0.15)";
      ctx.beginPath(); ctx.arc(cx, cy, 1.25, 0, TAU); ctx.fill();
      // arrow
      ctx.fillStyle = tool === "dig" ? "rgba(120,70,40,0.8)" : "rgba(255,255,255,0.9)";
      const d = tool === "dig" ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(cx - 0.15, cy - 0.12 * d); ctx.lineTo(cx + 0.15, cy - 0.12 * d); ctx.lineTo(cx, cy + 0.14 * d); ctx.fill();
    } else if (ui.link) {
      const { ax, ay, bx, by, ok, cost } = ui.link;
      ctx.strokeStyle = ok ? "rgba(255,255,255,0.95)" : "rgba(255,110,130,0.95)";
      ctx.lineWidth = 0.12; ctx.setLineDash([0.25, 0.15]); ctx.lineDashOffset = -time;
      ctx.beginPath(); ctx.moveTo(ax + 0.5, ay + 0.5); ctx.lineTo(bx + 0.5, by + 0.5); ctx.stroke();
      ctx.setLineDash([]);
      for (const [px, py] of [[ax, ay], [bx, by]]) { ctx.beginPath(); ctx.arc(px + 0.5, py + 0.5, 0.35, 0, TAU); ctx.stroke(); }
      const mx = (ax + bx) / 2 + 0.5, my = (ay + by) / 2 + 0.5 - 0.5;
      ctx.font = "800 0.42px ui-rounded, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineWidth = 0.12; ctx.strokeStyle = "rgba(40,30,60,0.7)";
      const label = ok ? `${cost}` : ui.link.why;
      ctx.strokeText(label, mx, my); ctx.fillStyle = ok ? "#ffe27a" : "#ffb3c0"; ctx.fillText(label, mx, my);
    } else if (tool && tool !== "hand") {
      const cx = Math.floor(x) + 0.5, cy = Math.floor(y) + 0.5;
      const free = gm.free(Math.floor(x), Math.floor(y));
      ctx.strokeStyle = free || tool === "erase" ? "rgba(255,255,255,0.95)" : "rgba(255,110,130,0.95)";
      ctx.lineWidth = 0.06;
      ctx.beginPath(); ctx.roundRect(cx - 0.5, cy - 0.5, 1, 1, 0.15); ctx.stroke();
      if (tool === "sponge") { ctx.setLineDash([0.15, 0.12]); ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
      if (tool === "straw") { ctx.setLineDash([0.15, 0.12]); ctx.strokeStyle = "rgba(255,160,200,0.7)"; ctx.beginPath(); ctx.arc(cx, cy, 8, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
      if (tool === "filter") { ctx.setLineDash([0.15, 0.12]); ctx.beginPath(); ctx.roundRect(cx - 1.5, cy - 1.5, 3, 3, 0.3); ctx.stroke(); ctx.setLineDash([]); }
    }
  }

  drawGlows(ctx, gm, time, L) {
    const dark = L.dark;
    const c = this.cam;
    ctx.globalCompositeOperation = "lighter";
    const glow = (wx, wy, r, rgb, a) => {
      if (a <= 0.01) return;
      const s = this.toScreen(wx, wy);
      const R = r * c.z;
      if (s.x < -R || s.y < -R || s.x > this.w + R || s.y > this.h + R) return;
      ctx.globalAlpha = Math.min(1, a);
      ctx.filter = "none";
      ctx.drawImage(this.tint(rgb), s.x - R, s.y - R, R * 2, R * 2);
    };
    if (dark > 0.02) {
      for (const h of gm.houses) glow(h.x + 0.5, h.y + 0.4, 1.1, "255,190,110", dark * 0.55);
      for (const l of gm.lanterns) if (l.lit) glow(l.x + 0.68, l.y - 0.1, 1.6, "255,200,120", 0.3 + dark * 0.7);
    } else for (const l of gm.lanterns) if (l.lit) glow(l.x + 0.68, l.y - 0.1, 0.8, "255,210,140", 0.35);
    // lava glows always, more at night
    const w = gm.world;
    if (this.hasLava) {
      for (let i = 0; i < gm.W * gm.H; i++) {
        if (w.fl[i] > 0.4 && w.d[i] > 0.04) glow((i % gm.W) + 0.5, ((i / gm.W) | 0) + 0.5, 1.2, "255,110,40", (0.12 + dark * 0.35) * Math.min(1, w.d[i] * 3));
      }
    }
    for (const o of gm.things) if (o.kind === "vent") glow(o.x + 0.5, o.y + 0.5, 1.4, "255,120,50", 0.25 + dark * 0.4 + 0.1 * Math.sin(time * 4));
    if (gm.jar && gm.jar.glow > 0.02) glow(gm.jar.x + 0.5, gm.jar.y, 1, "255,220,120", 0.3);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  tint(rgb) {
    this.tints = this.tints || {};
    if (this.tints[rgb]) return this.tints[rgb];
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${rgb},0.9)`);
    gr.addColorStop(0.4, `rgba(${rgb},0.35)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    this.tints[rgb] = c;
    return c;
  }
}
