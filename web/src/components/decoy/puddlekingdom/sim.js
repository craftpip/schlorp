// Liquid simulation on a height map ("virtual pipes" shallow water model).
// Every cell has a ground height and one pool of liquid whose make-up is
// tracked as fractions: honey, mud, lava, salt (the rest is clean water).
// Liquid accelerates toward lower neighbours, so it sloshes, pools,
// overflows and finds its way downhill. Honey and lava are thick: they move
// slowly and need a slope before they creep at all.
import { T, MAX_H } from "./terrain.js";

const G = 11;

export class World {
  constructor(W, H, g, t) {
    this.W = W; this.H = H;
    const N = W * H;
    this.N = N;
    this.g = g; this.t = t;
    const f = () => new Float32Array(N);
    this.d = f(); this.fh = f(); this.fm = f(); this.fl = f(); this.fs = f();
    this.nd = f(); this.nh = f(); this.nm = f(); this.nl = f(); this.ns = f();
    this.fR = f(); this.fL = f(); this.fU = f(); this.fD = f();
    this.blk = f(); this.soak = f(); this.wet = f(); this.vx = f(); this.vy = f();
    this.sea = new Uint8Array(N);
    this.seaLevel = -1;
    this.structs = [];
    this.sources = [];
    this.clouds = [];
    this.time = 0;
    this.events = [];
    this.flowTotal = 0;
    this.steamCount = 0;
    this.evap = 0.0028;
  }

  idx(x, y) { return y * this.W + x; }
  surf(i) { return this.g[i] + this.blk[i] + this.d[i]; }

  // Mark sea cells: below `level` and connected to the border.
  setSea(level) {
    const { W, H, g, sea } = this;
    this.seaLevel = level;
    const st = [];
    for (let x = 0; x < W; x++) { st.push(x, (H - 1) * W + x); }
    for (let y = 0; y < H; y++) { st.push(y * W, y * W + W - 1); }
    while (st.length) {
      const i = st.pop();
      if (sea[i] || g[i] >= level) continue;
      sea[i] = 1;
      const x = i % W, y = (i / W) | 0;
      if (x > 0) st.push(i - 1);
      if (x < W - 1) st.push(i + 1);
      if (y > 0) st.push(i - W);
      if (y < H - 1) st.push(i + W);
    }
    this.applySea();
  }

  applySea() {
    const { sea, g, d, fh, fm, fl, fs, seaLevel } = this;
    for (let i = 0; i < this.N; i++) {
      if (!sea[i]) continue;
      const want = seaLevel - g[i];
      if (want > 0) {
        if (fl[i] > 0.3 && d[i] > 0) continue; // lava standing on the sea
        d[i] = want; fh[i] = 0; fm[i] = 0; fl[i] = 0; fs[i] = 1;
      } else if (d[i] > 0 && fs[i] > 0.5) {
        d[i] = 0;
      }
    }
  }

  addLiquid(i, vol, h = 0, m = 0, l = 0, s = 0) {
    if (vol <= 0) return;
    const d0 = this.d[i], nd = d0 + vol;
    this.fh[i] = (this.fh[i] * d0 + h * vol) / nd;
    this.fm[i] = (this.fm[i] * d0 + m * vol) / nd;
    this.fl[i] = (this.fl[i] * d0 + l * vol) / nd;
    this.fs[i] = (this.fs[i] * d0 + s * vol) / nd;
    this.d[i] = nd;
  }

  // Remove volume proportionally from a cell.
  takeLiquid(i, vol) {
    const v = Math.min(vol, this.d[i]);
    this.d[i] -= v;
    if (this.d[i] < 1e-4) this.clearCell(i);
    return v;
  }

  clearCell(i) { this.d[i] = 0; this.fh[i] = 0; this.fm[i] = 0; this.fl[i] = 0; this.fs[i] = 0; }

  // Move volume from cell a to cell b, carrying its make-up.
  transfer(a, b, vol) {
    const v = Math.min(vol, this.d[a]);
    if (v <= 0) return 0;
    const h = this.fh[a], m = this.fm[a], l = this.fl[a], s = this.fs[a];
    this.takeLiquid(a, v);
    this.addLiquid(b, v, h, m, l, s);
    return v;
  }

  // Remove only one component (e.g. honey) from a cell, up to vol.
  takeComponent(i, key, vol) {
    const fr = this[key][i];
    const have = this.d[i] * fr;
    const v = Math.min(vol, have);
    if (v <= 0) return 0;
    const d0 = this.d[i], nd = d0 - v;
    if (nd < 1e-4) { this.clearCell(i); return v; }
    for (const k of ["fh", "fm", "fl", "fs"]) this[k][i] = (this[k][i] * d0 - (k === key ? v : 0)) / nd;
    this.d[i] = nd;
    return v;
  }

  flow(dt) {
    const { W, H, g, d, blk, fR, fL, fU, fD, fh, fl } = this;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const di = d[i];
        if (di <= 0) { fR[i] = 0; fL[i] = 0; fU[i] = 0; fD[i] = 0; continue; }
        const h = fh[i], l = fl[i];
        const mob = 1 - 0.75 * h - 0.62 * l;
        let damp = 0.993 - 0.08 * h - 0.07 * l;
        if (di < 0.04) damp *= 0.9;
        const ys = 0.03 * h + 0.045 * l;
        const k = dt * G * mob;
        const hi = g[i] + blk[i] + di;
        let r = 0, le = 0, u = 0, dn = 0;
        if (x < W - 1) { r = fR[i] * damp + k * (hi - (g[i + 1] + blk[i + 1] + d[i + 1]) - ys); if (r < 0) r = 0; }
        if (x > 0) { le = fL[i] * damp + k * (hi - (g[i - 1] + blk[i - 1] + d[i - 1]) - ys); if (le < 0) le = 0; }
        if (y > 0) { u = fU[i] * damp + k * (hi - (g[i - W] + blk[i - W] + d[i - W]) - ys); if (u < 0) u = 0; }
        if (y < H - 1) { dn = fD[i] * damp + k * (hi - (g[i + W] + blk[i + W] + d[i + W]) - ys); if (dn < 0) dn = 0; }
        const out = (r + le + u + dn) * dt;
        if (out > di) { const s = di / out; r *= s; le *= s; u *= s; dn *= s; }
        fR[i] = r; fL[i] = le; fU[i] = u; fD[i] = dn;
      }
    }
    const { fm, fs, nd, nh, nm, nl, ns, vx, vy } = this;
    let total = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const outV = (fR[i] + fL[i] + fU[i] + fD[i]) * dt;
        const rem = d[i] - outV;
        let ah = rem * fh[i], am = rem * fm[i], al = rem * fl[i], as = rem * fs[i];
        let inV = 0, vxs = fR[i] - fL[i], vys = fD[i] - fU[i];
        if (x > 0) { const v = fR[i - 1] * dt; if (v > 0) { const n = i - 1; inV += v; ah += v * fh[n]; am += v * fm[n]; al += v * fl[n]; as += v * fs[n]; vxs += fR[n]; } }
        if (x < W - 1) { const v = fL[i + 1] * dt; if (v > 0) { const n = i + 1; inV += v; ah += v * fh[n]; am += v * fm[n]; al += v * fl[n]; as += v * fs[n]; vxs -= fL[n]; } }
        if (y > 0) { const v = fD[i - W] * dt; if (v > 0) { const n = i - W; inV += v; ah += v * fh[n]; am += v * fm[n]; al += v * fl[n]; as += v * fs[n]; vys += fD[n]; } }
        if (y < H - 1) { const v = fU[i + W] * dt; if (v > 0) { const n = i + W; inV += v; ah += v * fh[n]; am += v * fm[n]; al += v * fl[n]; as += v * fs[n]; vys -= fU[n]; } }
        const nv = rem + inV;
        if (nv > 1e-4) {
          nd[i] = nv; const inv = 1 / nv;
          nh[i] = ah * inv; nm[i] = am * inv; nl[i] = al * inv; ns[i] = as * inv;
          const dd = 1 / (nv + 0.08);
          vx[i] = vx[i] * 0.85 + vxs * 0.5 * dd * 0.15;
          vy[i] = vy[i] * 0.85 + vys * 0.5 * dd * 0.15;
          total += outV;
        } else {
          nd[i] = 0; nh[i] = 0; nm[i] = 0; nl[i] = 0; ns[i] = 0; vx[i] *= 0.8; vy[i] *= 0.8;
        }
      }
    }
    // swap buffers
    this.d = nd; this.nd = d;
    this.fh = nh; this.nh = fh;
    this.fm = nm; this.nm = fm;
    this.fl = nl; this.nl = fl;
    this.fs = ns; this.ns = fs;
    this.flowTotal = this.flowTotal * 0.9 + (total / dt) * 0.1;
  }

  structures(dt) {
    const { d, W } = this;
    for (const s of this.structs) {
      if (s.dead) continue;
      if (s.kind === "pipe") {
        const a = s.a, b = s.b;
        const ha = this.surf(a), hb = this.surf(b);
        let q = (ha - hb) * 2.2;
        if (q > 2.6) q = 2.6; if (q < -2.6) q = -2.6;
        const src = q > 0 ? a : b, dst = q > 0 ? b : a;
        const mob = 1 - 0.8 * this.fh[src] - 0.8 * this.fl[src];
        const v = this.transfer(src, dst, Math.abs(q) * dt * mob);
        s.flow = s.flow * 0.95 + (q > 0 ? v : -v) / dt * 0.05;
      } else if (s.kind === "pump") {
        const mob = 1 - 0.6 * this.fh[s.a] - 0.7 * this.fl[s.a];
        const v = this.transfer(s.a, s.b, s.rate * dt * mob);
        s.flow = s.flow * 0.95 + (v / dt) * 0.05;
      } else if (s.kind === "filter") {
        let work = 0;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const x = s.x + ox, y = s.y + oy;
          if (x < 0 || y < 0 || x >= W || y >= this.H) continue;
          const i = y * W + x;
          if (d[i] <= 0 || this.fm[i] <= 0) continue;
          const before = this.fm[i];
          this.fm[i] = before * Math.max(0, 1 - 2.2 * dt) - 0.02 * dt;
          if (this.fm[i] < 0) this.fm[i] = 0;
          work += (before - this.fm[i]) * d[i];
        }
        s.work = s.work * 0.95 + (work / dt) * 0.05;
      } else if (s.kind === "sponge") {
        let took = 0;
        for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
          if (Math.abs(ox) + Math.abs(oy) > 3) continue;
          const x = s.x + ox, y = s.y + oy;
          if (x < 0 || y < 0 || x >= W || y >= this.H) continue;
          const i = y * W + x;
          if (d[i] <= 0.01 || this.fl[i] > 0.2 || this.sea[i]) continue;
          const room = s.cap - s.held;
          if (room <= 0) break;
          const v = this.takeLiquid(i, Math.min(room, d[i] * 1.2 * dt));
          s.held += v; took += v;
        }
        s.held = Math.max(0, s.held - 0.16 * dt);
        s.soak = s.soak * 0.9 + (took / dt) * 0.1;
        const ci = s.y * W + s.x;
        if (d[ci] > 0.12 && this.fl[ci] > 0.4) { s.dead = true; this.events.push({ k: "burn", x: s.x, y: s.y }); }
      }
    }
  }

  emit(dt) {
    for (const s of this.sources) {
      if (s.off) continue;
      const i = s.y * this.W + s.x;
      let rate = s.rate;
      if (s.drain) {
        let got = 0;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const x = s.x + ox, y = s.y + oy;
          if (x < 0 || y < 0 || x >= this.W || y >= this.H) continue;
          got += this.takeLiquid(y * this.W + x, rate * dt * (ox || oy ? 0.5 : 1));
        }
        s.flow = (s.flow || 0) * 0.95 + (got / dt) * 0.05;
        continue;
      }
      if (s.cap != null) {
        if (!s.open) continue;
        rate = Math.min(rate, s.left / dt);
        s.left -= rate * dt;
        if (s.left <= 0) { s.left = 0; s.open = false; }
      }
      if (s.pulse) rate *= 0.55 + 0.45 * Math.sin(this.time * s.pulse) ** 2 * 2;
      const L = s.liquid;
      this.addLiquid(i, rate * dt, L === "honey" ? 1 : 0, L === "mud" ? 1 : 0, L === "lava" ? 1 : 0, 0);
    }
    for (const c of this.clouds) {
      if (this.time < c.t0 || this.time > c.t1) { c.active = false; continue; }
      const p = (this.time - c.t0) / (c.t1 - c.t0);
      c.active = true;
      c.cx = c.x0 + (c.x1 - c.x0) * p; c.cy = c.y0 + (c.y1 - c.y0) * p;
      const ramp = Math.min(1, (this.time - c.t0) / 3, (c.t1 - this.time) / 3);
      c.k = ramp;
      const r = c.r, r2 = r * r;
      for (let y = Math.max(0, Math.floor(c.cy - r)); y <= Math.min(this.H - 1, Math.ceil(c.cy + r)); y++) {
        for (let x = Math.max(0, Math.floor(c.cx - r)); x <= Math.min(this.W - 1, Math.ceil(c.cx + r)); x++) {
          const dx = x + 0.5 - c.cx, dy = y + 0.5 - c.cy, q = dx * dx + dy * dy;
          if (q > r2) continue;
          const i = y * this.W + x;
          if (this.sea[i]) continue;
          this.addLiquid(i, c.rate * ramp * (1 - q / r2) * dt);
        }
      }
    }
  }

  // Lava meets anything wet: it sets into stone (raising the ground) and
  // boils the water off. Lava left alone cools slowly, faster when thin.
  react(dt) {
    const { g, t, N } = this;
    const d = this.d, fl = this.fl;
    for (let i = 0; i < N; i++) {
      if (d[i] <= 0 || fl[i] <= 0) continue;
      const lava = d[i] * fl[i];
      if (lava < 1e-6) { fl[i] = 0; continue; }
      const wetV = d[i] - lava;
      if (wetV > 0.02 || (this.sea[i] && g[i] < this.seaLevel)) {
        const boil = Math.min(wetV, lava * 0.7 + 0.02);
        g[i] = Math.min(MAX_H, g[i] + lava * 0.95);
        if (t[i] !== T.ROCK) t[i] = T.STONE;
        const left = wetV - boil;
        const h = this.fh[i], m = this.fm[i], s = this.fs[i];
        const keep = 1 - fl[i];
        this.clearCell(i);
        if (left > 0.003 && keep > 0) { this.addLiquid(i, left, h / keep, m / keep, 0, s / keep); }
        this.steamCount++;
        if (Math.random() < 0.25) this.events.push({ k: "steam", x: i % this.W, y: (i / this.W) | 0 });
      } else {
        const c = Math.min(lava, dt * (0.001 + (d[i] < 0.04 ? 0.004 : 0)));
        g[i] = Math.min(MAX_H, g[i] + c * 0.95);
        d[i] -= c;
        if (d[i] < 0.0003) { g[i] += d[i]; this.clearCell(i); }
        else if (c > 0 && d[i] < 0.08 && t[i] !== T.ROCK) t[i] = T.STONE;
      }
    }
  }

  weather(dt) {
    const { d, fh, fl, t, soak, wet, N } = this;
    const ev = this.evap * dt;
    for (let i = 0; i < N; i++) {
      if (d[i] > 0) {
        if (!this.sea[i]) {
          const waterish = 1 - fh[i] - fl[i];
          let loss = ev * waterish + 0.0004 * dt * fh[i];
          if (t[i] === T.SAND && soak[i] < 0.45 && waterish > 0.3) {
            const s = Math.min(0.05 * dt, 0.45 - soak[i]);
            soak[i] += s; loss += s;
          }
          d[i] -= loss;
          if (d[i] < (fh[i] > 0.3 || fl[i] > 0.3 ? 0.0002 : 0.0015)) this.clearCell(i);
        }
        if (d[i] > 0.03) wet[i] = 1;
      }
      if (wet[i] > 0) wet[i] -= 0.03 * dt;
      if (soak[i] > 0) soak[i] -= 0.002 * dt;
    }
  }

  step(dt) {
    this.time += dt;
    this.emit(dt);
    this.flow(dt);
    this.structures(dt);
    this.react(dt);
    if (this.seaLevel > 0) this.applySea();
    this.weather(dt);
  }

  totalVolume(key) {
    let s = 0;
    for (let i = 0; i < this.N; i++) if (!this.sea[i]) s += key ? this.d[i] * this[key][i] : this.d[i];
    return s;
  }
}
