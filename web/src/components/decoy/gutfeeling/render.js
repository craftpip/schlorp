// Gut Feeling: drawing the game screen (HUD, the outside window, the stomach),
// the title backdrop and the evolution scene.

import { THINGS, SNACKS, STAGES, DAY_LENGTH } from "./data.js";
import { WORLD_H, WALL, CORNER } from "./game.js";
import {
  TAU, INK, clamp, rr, drawThing, drawSnack, drawMonster, drawBlob, drawCreature,
  drawBackdrop, drawWaterFront, drawIcon, ball, shine, star,
} from "./art.js";

const FONT = "ui-rounded, 'SF Pro Rounded', 'Nunito', system-ui, -apple-system, 'Segoe UI', sans-serif";
const CAT_COL = { food: "#4ade80", poison: "#d946ef", coin: "#facc15", junk: "#a8a29e" };
const easeBack = (x) => { x = clamp(x, 0, 1); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

export function computeLayout(cw, ch) {
  const hudH = clamp(Math.round(ch * 0.065), 42, 54);
  const portrait = cw / ch < 1.12;
  const pad = 8;
  let out, st;
  if (portrait) {
    const oh = clamp(Math.round(ch * 0.25), 140, 300);
    out = { x: pad, y: hudH + 2, w: cw - pad * 2, h: oh };
    st = { x: 0, y: out.y + oh + 4, w: cw, h: ch - (out.y + oh + 4) };
  } else {
    const ow = clamp(Math.round(cw * 0.31), 250, 560);
    out = { x: pad, y: hudH + 2, w: ow, h: ch - hudH - 2 - pad };
    st = { x: ow + pad * 2, y: hudH, w: cw - ow - pad * 2, h: ch - hudH };
  }
  return { cw, ch, hudH, portrait, out, st };
}

export function fitWorld(g, L) {
  const st = L.st;
  const S = Math.min(st.w / g.W, st.h / g.H);
  return { S, ox: st.x + (st.w - g.W * S) / 2, oy: st.y + (st.h - g.H * S) / 2 };
}

// ---------------------------------------------------------- stomach decor
let decoCache = null;
function deco(W, H) {
  if (decoCache && decoCache.W === W) return decoCache;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // perimeter of the rounded chamber
  const pts = [];
  const x0 = WALL, y0 = WALL, x1 = W - WALL, y1 = H - WALL, R = CORNER;
  const segs = [];
  const line = (ax, ay, bx, by, nx, ny) => segs.push({ k: "l", ax, ay, bx, by, nx, ny, len: Math.hypot(bx - ax, by - ay) });
  const arc = (cx, cy, a0, a1) => segs.push({ k: "a", cx, cy, a0, a1, len: Math.abs(a1 - a0) * R });
  line(x0 + R, y0, x1 - R, y0, 0, -1);
  arc(x1 - R, y0 + R, -Math.PI / 2, 0);
  line(x1, y0 + R, x1, y1, 1, 0);
  line(x1, y1, x0, y1, 0, 1);
  line(x0, y1, x0, y0 + R, -1, 0);
  arc(x0 + R, y0 + R, Math.PI, Math.PI * 1.5);
  const total = segs.reduce((a, s) => a + s.len, 0);
  const n = 160;
  let si = 0, acc = 0;
  for (let i = 0; i < n; i++) {
    const d = (i / n) * total;
    while (d > acc + segs[si].len) { acc += segs[si].len; si++; }
    const s = segs[si], f = (d - acc) / s.len;
    if (s.k === "l") pts.push({ x: s.ax + (s.bx - s.ax) * f, y: s.ay + (s.by - s.ay) * f, nx: s.nx, ny: s.ny, s: d });
    else { const a = s.a0 + (s.a1 - s.a0) * f; pts.push({ x: s.cx + Math.cos(a) * R, y: s.cy + Math.sin(a) * R, nx: Math.cos(a), ny: Math.sin(a), s: d }); }
  }
  // veins hugging the walls
  const veins = [];
  for (let i = 0; i < 9; i++) {
    const p = pts[(rnd() * n) | 0];
    const v = [{ x: p.x - p.nx * 6, y: p.y - p.ny * 6 }];
    let a = Math.atan2(-p.ny, -p.nx) + (rnd() - 0.5);
    let x = v[0].x, y = v[0].y;
    for (let k = 0; k < 6; k++) { a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * 14; y += Math.sin(a) * 14; v.push({ x, y }); }
    veins.push(v);
    const b = [v[3]]; let ba = a + (rnd() < 0.5 ? 1 : -1); let bx = v[3].x, by = v[3].y;
    for (let k = 0; k < 3; k++) { ba += (rnd() - 0.5) * 0.6; bx += Math.cos(ba) * 11; by += Math.sin(ba) * 11; b.push({ x: bx, y: by }); }
    veins.push(b);
  }
  const spots = [];
  for (let i = 0; i < 70; i++) spots.push({ x: WALL + rnd() * (W - WALL * 2), y: WALL + rnd() * (H - WALL * 2), r: 1 + rnd() * 3.5, a: 0.05 + rnd() * 0.1 });
  decoCache = { W, pts, veins, spots };
  return decoCache;
}

// The chamber's flesh (gradient, speckles, inner shadow) only changes with
// the size, so it is drawn once into an offscreen canvas.
let interiorCache = null;
function interior(g, k) {
  const key = `${g.W}x${g.H}x${k.toFixed(3)}`;
  if (interiorCache && interiorCache.key === key) return interiorCache.c;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(g.W * k)); c.height = Math.max(1, Math.ceil(g.H * k));
  const x = c.getContext("2d");
  x.scale(k, k);
  const cg = x.createRadialGradient(g.W / 2, g.H * 0.42, 20, g.W / 2, g.H * 0.5, Math.max(g.W, g.H) * 0.72);
  cg.addColorStop(0, "#ffc2d4"); cg.addColorStop(0.45, "#f58cab"); cg.addColorStop(1, "#b93a6c");
  x.fillStyle = cg; x.fillRect(0, 0, g.W, g.H);
  const dc = deco(g.W, g.H);
  for (const s of dc.spots) { x.fillStyle = `rgba(255,240,245,${s.a})`; x.beginPath(); x.arc(s.x, s.y, s.r, 0, TAU); x.fill(); }
  x.beginPath(); dc.pts.forEach((p, i) => (i ? x.lineTo(p.x + p.nx * 4, p.y + p.ny * 4) : x.moveTo(p.x + p.nx * 4, p.y + p.ny * 4))); x.closePath();
  x.save(); x.clip();
  x.shadowColor = "rgba(100,10,55,0.55)"; x.shadowBlur = 38 * k;
  x.strokeStyle = "rgba(100,10,55,0.6)"; x.lineWidth = 24; x.stroke();
  x.shadowBlur = 12 * k; x.lineWidth = 10; x.stroke();
  x.restore();
  interiorCache = { key, c };
  return c;
}

function chamberPath(ctx, g, t, extra = 0) {
  const { pts } = deco(g.W, g.H);
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const w = 4 + extra + 2.5 * Math.sin(p.s * 0.045 + t * 1.4) + 1.5 * Math.sin(p.s * 0.11 - t * 2.1)
      + g.wobble * 7 * Math.sin(p.s * 0.03 - t * 11);
    const x = p.x + p.nx * w, y = p.y + p.ny * w;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
}

// ------------------------------------------------------------- the stomach
export function drawStomach(ctx, g, L, t) {
  const { S, ox, oy } = fitWorld(g, L);
  const geo = g.geo, p = g.player, u = g.save.upgrades;
  const st = L.st;
  // background flesh behind the chamber
  ctx.save();
  ctx.beginPath(); ctx.rect(st.x, st.y, st.w, st.h); ctx.clip();
  const bg = ctx.createRadialGradient(st.x + st.w / 2, st.y + st.h / 2, 10, st.x + st.w / 2, st.y + st.h / 2, Math.max(st.w, st.h) * 0.7);
  bg.addColorStop(0, "#5a1640"); bg.addColorStop(1, "#22061b");
  ctx.fillStyle = bg; ctx.fillRect(st.x, st.y, st.w, st.h);

  const sh = g.shake;
  ctx.translate(ox + (Math.random() - 0.5) * sh * S, oy + (Math.random() - 0.5) * sh * S);
  ctx.scale(S, S);
  const pulse = 0.5 + 0.5 * Math.sin(t * 1.3);

  // fleshy outer layers
  chamberPath(ctx, g, t, 12);
  ctx.fillStyle = "#6b1442"; ctx.fill();
  chamberPath(ctx, g, t, 6);
  ctx.fillStyle = "#9b2c5f"; ctx.fill();
  // chamber
  chamberPath(ctx, g, t);
  ctx.save();
  ctx.clip();
  const dc = deco(g.W, g.H);
  ctx.drawImage(interior(g, ctx.getTransform().a), 0, 0, g.W, g.H);
  // rugae: soft folds that sway
  ctx.lineCap = "round";
  for (let i = 0; i < 5; i++) {
    const x = g.W * (0.14 + i * 0.18);
    const sway = Math.sin(t * 0.9 + i) * 8 + g.wobble * 10 * Math.sin(t * 9 + i);
    const path = (dx, dy) => { ctx.beginPath(); ctx.moveTo(x + dx, WALL + 20 + dy); ctx.bezierCurveTo(x + sway + 20 + dx, g.H * 0.3 + dy, x - sway - 20 + dx, g.H * 0.55 + dy, x + (g.W / 2 - x) * 0.35 + dx, geo.floorY - 10 + dy); };
    path(3, 4); ctx.strokeStyle = "rgba(122,24,70,0.16)"; ctx.lineWidth = 13; ctx.stroke();
    path(0, 0); ctx.strokeStyle = "rgba(255,220,232,0.22)"; ctx.lineWidth = 9; ctx.stroke();
  }
  ctx.globalAlpha = 0.5 + pulse * 0.5;
  ctx.strokeStyle = "rgba(120,30,110,0.25)"; ctx.lineWidth = 2.2;
  for (const v of dc.veins) { ctx.beginPath(); v.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke(); }
  ctx.globalAlpha = 1;
  ctx.restore();
  chamberPath(ctx, g, t);
  ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.stroke();

  drawEsophagus(ctx, g, t);
  for (const v of g.valves) drawValve(ctx, g, v, t);
  if (g.gland) drawGland(ctx, g, t);

  // things in the acid go first (behind the acid surface)
  for (const it of g.items) if (it.state === "digest") drawItem(ctx, g, it, t);
  drawPool(ctx, g, t);
  drawLedges(ctx, g, t, u.conveyor);

  // grab hint
  if (!p.carry && !g.over) {
    let best = null, bd = 1e9;
    for (const it of g.items) {
      if (it.state !== "free" || it.cat === "coin") continue;
      const d = Math.hypot(it.x - p.x, it.y - p.y) - it.r - p.r;
      if (d < 28 && d < bd) { bd = d; best = it; }
    }
    if (best) {
      ctx.save(); ctx.setLineDash([4, 4]); ctx.lineDashOffset = -t * 20;
      ctx.beginPath(); ctx.arc(best.x, best.y, best.r + 6, 0, TAU);
      ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    }
  }

  for (const it of g.items) if (it.state !== "digest" && it !== p.carry) drawItem(ctx, g, it, t);
  for (const m of g.monsters) {
    ctx.save();
    if (m.spawnT > 0) { const k = 1 - m.spawnT / 0.6; ctx.translate(m.x, m.y); ctx.scale(0.4 + k * 0.6, 0.4 + k * 0.6); ctx.translate(-m.x, -m.y); }
    drawMonster(ctx, m, t);
    ctx.restore();
  }
  for (const c of g.cells) drawCell(ctx, c, t);

  // goo bridge to the carried thing
  if (p.carry) {
    const it = p.carry;
    const dx = it.x - p.x, dy = it.y - p.y, d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d, w = Math.min(p.r, it.r) * 0.55;
    ctx.beginPath();
    ctx.moveTo(p.x + nx * w * 1.4, p.y + ny * w * 1.4);
    ctx.quadraticCurveTo((p.x + it.x) / 2 + nx * w * 0.4, (p.y + it.y) / 2 + ny * w * 0.4, it.x + nx * w, it.y + ny * w);
    ctx.lineTo(it.x - nx * w, it.y - ny * w);
    ctx.quadraticCurveTo((p.x + it.x) / 2 - nx * w * 0.4, (p.y + it.y) / 2 - ny * w * 0.4, p.x - nx * w * 1.4, p.y - ny * w * 1.4);
    ctx.closePath(); ctx.fillStyle = "rgba(94,234,212,0.7)"; ctx.fill();
  }
  drawBlob(ctx, p, t, 1);
  if (p.carry) drawItem(ctx, g, p.carry, t);

  // particles
  for (const q of g.parts) {
    const k = 1 - q.t / q.life;
    if (q.kind === "ring") {
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (1 + (1 - k) * 2), 0, TAU);
      ctx.strokeStyle = q.color; ctx.globalAlpha = k; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
    } else if (q.kind === "star") {
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.t * 6); ctx.globalAlpha = k; star(ctx, q.r * (0.5 + k * 0.5), q.color); ctx.restore();
    } else if (q.kind === "smoke") {
      ctx.globalAlpha = k * 0.6; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (1 + (1 - k) * 1.5), 0, TAU); ctx.fillStyle = q.color; ctx.fill(); ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = k; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (0.4 + 0.6 * k), 0, TAU); ctx.fillStyle = q.color; ctx.fill(); ctx.globalAlpha = 1;
    }
  }
  for (const b of g.bubbles) {
    if (!b.big) continue;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.25, 0, TAU); ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.fill();
  }
  // floating text
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const q of g.texts) {
    const k = q.t / q.life;
    const pop = q.t < 0.15 ? 0.6 + (q.t / 0.15) * 0.5 : 1.1 - Math.min(0.1, (q.t - 0.15));
    ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
    ctx.font = `900 ${q.size * pop}px ${FONT}`;
    ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.lineJoin = "round";
    ctx.strokeText(q.str, q.x, q.y); ctx.fillStyle = q.color; ctx.fillText(q.str, q.x, q.y);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // screen overlays
  if (g.flash > 0) {
    const fl = ctx.createRadialGradient(st.x + st.w / 2, st.y + st.h / 2, Math.min(st.w, st.h) * 0.3, st.x + st.w / 2, st.y + st.h / 2, Math.max(st.w, st.h) * 0.7);
    fl.addColorStop(0, "rgba(244,63,94,0)"); fl.addColorStop(1, `rgba(244,63,94,${g.flash * 0.7})`);
    ctx.fillStyle = fl; ctx.fillRect(st.x, st.y, st.w, st.h);
  }
  if (g.health < 30 && !g.over) {
    const a = (0.5 + 0.5 * Math.sin(t * 5)) * (1 - g.health / 30) * 0.45;
    const fl = ctx.createRadialGradient(st.x + st.w / 2, st.y + st.h / 2, Math.min(st.w, st.h) * 0.35, st.x + st.w / 2, st.y + st.h / 2, Math.max(st.w, st.h) * 0.7);
    fl.addColorStop(0, "rgba(220,38,38,0)"); fl.addColorStop(1, `rgba(220,38,38,${a})`);
    ctx.fillStyle = fl; ctx.fillRect(st.x, st.y, st.w, st.h);
  }
  drawBadges(ctx, g, L, t);
  ctx.restore();

  // joystick
  if (g.joy.active && g.joy.show) {
    const j = g.joy, R = j.R;
    ctx.beginPath(); ctx.arc(j.ox, j.oy, R, 0, TAU);
    ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.stroke();
    ball(ctx, j.ox + j.dx * R, j.oy + j.dy * R, R * 0.45, "rgba(214,255,246,0.9)", "rgba(13,148,136,0.9)", 2.5);
  }
}

function drawItem(ctx, g, it, t) {
  ctx.save();
  ctx.translate(it.x, it.y);
  let s = 1;
  if (it.state === "digest") s = Math.max(0.05, 1 - it.dig * 0.9);
  if (it.state === "eaten") s = Math.max(0, 1 - it.eat);
  if (it.state === "spit") s = Math.max(0.1, 1 - it.spit.t * 0.85);
  if (g.t - it.born < 0.25) s *= 0.5 + (g.t - it.born) * 2;
  const sq = it.sq;
  if (it.cat === "poison" && (it.state === "free" || it.state === "carried")) {
    const f = it.fuse / Math.max(1, it.fuseMax);
    const beat = 1 + Math.max(0, Math.sin(g.t * (4 + (1 - f) * 16))) * 0.12 * (1.3 - f);
    s *= beat;
    // fuse ring
    ctx.beginPath(); ctx.arc(0, 0, it.r + 7, -Math.PI / 2, -Math.PI / 2 + TAU * f);
    ctx.strokeStyle = f < 0.3 ? "#ef4444" : "#d9f99d"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.stroke();
    ctx.fillStyle = `rgba(190,242,100,${0.18 + (1 - f) * 0.2})`;
    ctx.beginPath(); ctx.arc(0, 0, it.r * 1.6, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, it.r * 1.25, 0, TAU); ctx.fill();
    if (it.neut > 0) { ctx.beginPath(); ctx.arc(0, 0, it.r + 11, -Math.PI / 2, -Math.PI / 2 + TAU * it.neut); ctx.strokeStyle = "#fef08a"; ctx.lineWidth = 2.5; ctx.stroke(); }
  }
  ctx.scale(s * (1 + sq * 0.28), s * (1 - sq * 0.28));
  if (it.cat !== "coin") ctx.rotate(it.cat === "food" || it.cat === "poison" ? it.rot * 0.35 : it.rot * 0.5);
  if (it.state === "digest") ctx.globalAlpha = 1 - it.dig * 0.4;
  if (it.cat === "coin") ctx.scale(Math.abs(Math.cos((g.t + it.born) * 3)) * 0.7 + 0.3, 1);
  spriteThing(ctx, it.id, it.r);
  ctx.restore();
}

// Things are drawn once per size into little sprite canvases: far cheaper
// than re-drawing gradients and outlines for every item every frame.
const sprites = new Map();
function spriteThing(ctx, id, r) {
  const m = ctx.getTransform();
  const k = Math.hypot(m.a, m.b);
  const px = Math.max(4, Math.ceil(r * k * 2.8 / 4) * 4);
  const key = id + "|" + px;
  let c = sprites.get(key);
  if (!c) {
    if (sprites.size > 300) sprites.clear();
    c = document.createElement("canvas");
    c.width = c.height = px;
    const x = c.getContext("2d");
    x.translate(px / 2, px / 2);
    const rr2 = px / 2.8;
    if (id === "coin") {
      // the spin is applied by the caller
      x.beginPath(); x.arc(0, 0, rr2, 0, TAU);
      const gr = x.createRadialGradient(-rr2 * 0.35, -rr2 * 0.4, rr2 * 0.1, 0, 0, rr2);
      gr.addColorStop(0, "#fef08a"); gr.addColorStop(1, "#ca8a04");
      x.fillStyle = gr; x.fill(); x.lineWidth = rr2 * 0.13; x.strokeStyle = INK; x.stroke();
      x.beginPath(); x.arc(0, 0, rr2 * 0.62, 0, TAU); x.strokeStyle = "rgba(146,64,14,0.6)"; x.lineWidth = rr2 * 0.09; x.stroke();
      x.fillStyle = "rgba(146,64,14,0.7)"; x.font = `900 ${rr2 * 0.9}px system-ui, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("s", 0, rr2 * 0.02);
      shine(x, -rr2 * 0.35, -rr2 * 0.4, rr2 * 0.25, rr2 * 0.12);
    } else drawThing(x, id, rr2, 0.6);
    sprites.set(key, c);
  }
  ctx.drawImage(c, -r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
}

function drawEsophagus(ctx, g, t) {
  const x = g.W / 2, y = WALL - 2, o = g.eso;
  ctx.save();
  ctx.beginPath(); ctx.ellipse(x, y, 42, 16, 0, 0, TAU);
  ctx.fillStyle = "#c2416c"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  const rw = 18 + o * 14, rh = 4 + o * 9;
  const gr = ctx.createRadialGradient(x, y, 1, x, y, rw);
  gr.addColorStop(0, "#1a0414"); gr.addColorStop(1, "#5b1238");
  ctx.beginPath(); ctx.ellipse(x, y + 1, rw, rh, 0, 0, TAU); ctx.fillStyle = gr; ctx.fill();
  ctx.strokeStyle = "rgba(59,13,46,0.5)"; ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * rw, y + 1 + Math.sin(a) * rh); ctx.lineTo(x + Math.cos(a) * 38, y + Math.sin(a) * 14); ctx.stroke(); }
  shine(ctx, x - 22, y - 6, 9, 3, 0.45, 0);
  ctx.restore();
}

function drawValve(ctx, g, v, t) {
  const p = g.player;
  const wants = p.carry && (p.carry.cat === "poison" || p.carry.cat === "junk");
  const anyPoison = g.items.some((i) => i.cat === "poison" && i.state === "free");
  ctx.save(); ctx.translate(v.x, v.y);
  if (wants || anyPoison) {
    const k = 0.5 + 0.5 * Math.sin(t * 6);
    ctx.beginPath(); ctx.arc(0, 0, 34 + k * 6, 0, TAU);
    ctx.strokeStyle = `rgba(217,249,157,${wants ? 0.4 + k * 0.4 : 0.2 + k * 0.15})`; ctx.lineWidth = 3; ctx.setLineDash([6, 6]); ctx.lineDashOffset = t * 15 * v.side; ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.scale(1, 1.25);
  const o = clamp(v.open, 0, 1.3);
  const g1 = ctx.createRadialGradient(-v.side * 4, -4, 2, 0, 0, 24);
  g1.addColorStop(0, "#f9a8d4"); g1.addColorStop(1, "#9d174d");
  ctx.beginPath(); ctx.arc(0, 0, 22 + o * 3, 0, TAU); ctx.fillStyle = g1; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  const hole = 3.5 + o * 11;
  ctx.beginPath(); ctx.arc(0, 0, hole, 0, TAU); ctx.fillStyle = "#1a0414"; ctx.fill();
  ctx.strokeStyle = "rgba(59,13,46,0.55)"; ctx.lineWidth = 1.6;
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + Math.sin(t * 2) * 0.05; ctx.beginPath(); ctx.moveTo(Math.cos(a) * hole, Math.sin(a) * hole); ctx.quadraticCurveTo(Math.cos(a + 0.2) * 14, Math.sin(a + 0.2) * 14, Math.cos(a) * 21, Math.sin(a) * 21); ctx.stroke(); }
  ctx.restore();
  // label
  ctx.save();
  ctx.translate(v.x - v.side * 2, v.y - 44);
  ctx.font = `900 11px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const tw = ctx.measureText("SPIT").width + 14;
  ctx.beginPath(); rr(ctx, -tw / 2 - v.side * 8, -9, tw, 18, 9); ctx.fillStyle = "#fef9c3"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = INK; ctx.fillText("SPIT", -v.side * 8, 0.5);
  ctx.restore();
}

function drawGland(ctx, g, t) {
  const gl = g.gland, lvl = g.save.upgrades.gland;
  const k = 0.5 + 0.5 * Math.sin(t * 3);
  if (gl.targets.length) {
    ctx.save(); ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.arc(gl.x, gl.y, gl.r, -Math.PI / 2, Math.PI / 2); ctx.strokeStyle = "rgba(190,242,100,0.4)"; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    for (const it of gl.targets) {
      ctx.beginPath(); ctx.moveTo(gl.x + 12, gl.y);
      const mx = (gl.x + it.x) / 2 + Math.sin(t * 30) * 8, my = (gl.y + it.y) / 2 + Math.cos(t * 27) * 8;
      ctx.quadraticCurveTo(mx, my, it.x, it.y);
      ctx.strokeStyle = "rgba(217,249,157,0.85)"; ctx.lineWidth = 2.5; ctx.stroke();
    }
  }
  ctx.save(); ctx.translate(gl.x, gl.y);
  const s = 13 + lvl * 3;
  ctx.beginPath(); ctx.ellipse(4, 0, s * (1 + k * 0.06), s * 1.25, 0, 0, TAU);
  const gg = ctx.createRadialGradient(0, -4, 2, 4, 0, s * 1.3);
  gg.addColorStop(0, "#ecfccb"); gg.addColorStop(0.5, "#a3e635"); gg.addColorStop(1, "#3f6212");
  ctx.fillStyle = gg; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  for (let i = 0; i < lvl + 1; i++) { ctx.beginPath(); ctx.arc(2 + Math.sin(t * 2 + i * 2) * 4, -s * 0.4 + i * 7, 2, 0, TAU); ctx.fill(); }
  shine(ctx, -1, -s * 0.6, s * 0.3, s * 0.15, 0.7, -0.4);
  ctx.restore();
}

function drawPool(ctx, g, t) {
  const geo = g.geo, L = geo.poolL, R = geo.poolR, B = geo.poolBottom + 4;
  const surf = (x) => geo.acidY + Math.sin(x * 0.07 + t * 2.6) * 2 + Math.sin(x * 0.03 - t * 1.7) * 1.5 + g.wobble * 4 * Math.sin(x * 0.05 + t * 12);
  // basin flesh
  ctx.beginPath(); ctx.moveTo(L - 6, geo.floorY); ctx.lineTo(L - 6, B - 18); ctx.quadraticCurveTo(L - 6, B + 6, L + 20, B + 6); ctx.lineTo(R - 20, B + 6); ctx.quadraticCurveTo(R + 6, B + 6, R + 6, B - 18); ctx.lineTo(R + 6, geo.floorY);
  ctx.fillStyle = "#7d1d4a"; ctx.fill();
  // glow above
  ctx.save(); ctx.translate((L + R) / 2, geo.acidY); ctx.scale(1, 0.45);
  const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, (R - L) * 0.7);
  gl.addColorStop(0, "rgba(217,249,157,0.4)"); gl.addColorStop(1, "rgba(217,249,157,0)");
  ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, (R - L) * 0.7, Math.PI, 0); ctx.fill(); ctx.restore();
  // acid
  ctx.beginPath();
  for (let x = L; x <= R; x += 6) ctx.lineTo(x, surf(x));
  ctx.lineTo(R, B - 14); ctx.quadraticCurveTo(R, B, R - 14, B); ctx.lineTo(L + 14, B); ctx.quadraticCurveTo(L, B, L, B - 14); ctx.closePath();
  const ag = ctx.createLinearGradient(0, geo.acidY, 0, B);
  ag.addColorStop(0, "rgba(217,249,157,0.82)"); ag.addColorStop(0.35, "rgba(132,204,22,0.85)"); ag.addColorStop(1, "rgba(54,83,20,0.95)");
  ctx.fillStyle = ag; ctx.fill();
  // bubbles
  for (const b of g.bubbles) {
    if (b.big) continue;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fillStyle = "rgba(236,252,203,0.35)"; ctx.fill();
    ctx.strokeStyle = "rgba(236,252,203,0.8)"; ctx.lineWidth = 1; ctx.stroke();
  }
  // surface highlight
  ctx.beginPath(); for (let x = L; x <= R; x += 6) { const y = surf(x); x === L ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
  ctx.strokeStyle = "#f7fee7"; ctx.lineWidth = 2.5; ctx.stroke();
  // steam
  for (let i = 0; i < 4; i++) {
    const k = ((t * 0.35 + i * 0.25) % 1);
    const x = L + (R - L) * (0.2 + i * 0.2) + Math.sin(t + i) * 6;
    ctx.beginPath(); ctx.arc(x, geo.acidY - 6 - k * 40, 5 + k * 7, 0, TAU); ctx.fillStyle = `rgba(247,254,231,${0.22 * (1 - k)})`; ctx.fill();
  }
}

function drawLedges(ctx, g, t, conveyor) {
  const geo = g.geo, f = geo.floorY, B = g.H + 10;
  const ledge = (x0, x1) => {
    ctx.beginPath(); ctx.moveTo(x0, B); ctx.lineTo(x0, f);
    const n = Math.max(2, Math.round(Math.abs(x1 - x0) / 40));
    for (let i = 0; i < n; i++) {
      const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n;
      ctx.quadraticCurveTo((a + b) / 2, f - 4 - Math.sin(i * 2.1 + t * 1.2) * 1.5, b, f);
    }
    ctx.lineTo(x1, B); ctx.closePath();
    const lg = ctx.createLinearGradient(0, f, 0, g.H);
    lg.addColorStop(0, "#e56b93"); lg.addColorStop(1, "#7d1d4a");
    ctx.fillStyle = lg; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x0 + 4, f + 4); ctx.lineTo(x1 - 4, f + 4); ctx.strokeStyle = "rgba(255,220,232,0.4)"; ctx.lineWidth = 2; ctx.stroke();
  };
  ledge(0, geo.poolL - 6);
  ledge(geo.poolR + 6, g.W);
  // lips
  for (const x of [geo.poolL, geo.poolR]) { ball(ctx, x, f, 8, "#fbcfe8", "#be185d", 2.5); }
  if (conveyor > 0) {
    ctx.strokeStyle = "#fce7f3"; ctx.lineCap = "round"; ctx.lineWidth = 2;
    for (const [x0, x1, dir] of [[WALL + 10, geo.poolL - 14, 1], [geo.poolR + 14, g.W - WALL - 10, -1]]) {
      for (let x = x0; x < x1; x += 11 - conveyor * 1.5) {
        const sw = Math.sin(t * (6 + conveyor * 3) - x * 0.25 * dir) * 0.5;
        const a = -Math.PI / 2 + dir * (0.5 + sw);
        ctx.beginPath(); ctx.moveTo(x, f + 1); ctx.lineTo(x + Math.cos(a) * 8, f + 1 + Math.sin(a) * 8); ctx.stroke();
      }
    }
  }
}

function drawCell(ctx, c, t) {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.beginPath(); ctx.arc(0, 0, c.r * (1 + 0.06 * Math.sin(t * 6 + c.a)), 0, TAU);
  const g = ctx.createRadialGradient(-c.r * 0.3, -c.r * 0.4, 1, 0, 0, c.r);
  g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#bae6fd");
  ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
  ctx.fillStyle = "#7dd3fc"; ctx.beginPath(); ctx.arc(c.r * 0.25, c.r * 0.3, c.r * 0.28, 0, TAU); ctx.fill();
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(-c.r * 0.3, -c.r * 0.1, c.r * 0.14, 0, TAU); ctx.arc(c.r * 0.3, -c.r * 0.1, c.r * 0.14, 0, TAU); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-c.r * 0.5, -c.r * 0.45); ctx.lineTo(-c.r * 0.12, -c.r * 0.3); ctx.moveTo(c.r * 0.5, -c.r * 0.45); ctx.lineTo(c.r * 0.12, -c.r * 0.3); ctx.stroke();
  ctx.restore();
}

function pill(ctx, x, y, w, h, fill = "rgba(40,6,32,0.78)") {
  rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,200,225,0.35)"; ctx.stroke();
}

function drawBadges(ctx, g, L, t) {
  const st = L.st, h = clamp(L.hudH * 0.62, 26, 34), pad = 8;
  const font = Math.round(h * 0.52);
  ctx.font = `900 ${font}px ${FONT}`; ctx.textBaseline = "middle"; ctx.textAlign = "left";
  const total = g.save.coins + g.day.coins;
  const cs = String(total);
  let w = h + ctx.measureText(cs).width + 14;
  pill(ctx, st.x + pad, st.y + pad, w, h);
  drawIcon(ctx, "coin", st.x + pad + h * 0.55, st.y + pad + h / 2, h * 0.36);
  ctx.fillStyle = "#fef08a"; ctx.fillText(cs, st.x + pad + h, st.y + pad + h / 2 + 1);
  // day clock
  const left = Math.max(0, g.dayLen - g.dayTime);
  const mm = Math.floor(left / 60), ss = Math.floor(left % 60);
  const ts = `Day ${g.save.day} · ${mm}:${String(ss).padStart(2, "0")}`;
  w = ctx.measureText(ts).width + h + 14;
  const x = st.x + st.w - pad - w;
  pill(ctx, x, st.y + pad, w, h);
  const cx = x + h * 0.55, cy = st.y + pad + h / 2, r = h * 0.32;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fillStyle = "#1e1b4b"; ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * (left / g.dayLen)); ctx.closePath(); ctx.fillStyle = left < 20 ? "#fb923c" : "#fde047"; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = INK; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
  ctx.fillStyle = left < 20 && Math.sin(t * 8) > 0 ? "#fdba74" : "#fce7f3"; ctx.fillText(ts, x + h, cy + 1);
}

// ------------------------------------------------------------------- HUD
export function drawHud(ctx, g, L, t, rightPad) {
  const h = L.hudH;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#4a1239"); bg.addColorStop(1, "#2a0820");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, L.cw, h);
  ctx.fillStyle = "rgba(255,190,220,0.18)"; ctx.fillRect(0, h - 2, L.cw, 2);
  const bars = [
    ["hunger", "Fullness", g.hunger, "#fb923c", "#fdba74"],
    ["happy", "Happiness", g.happy, "#eab308", "#fde047"],
    ["health", "Health", g.health, "#e11d48", "#fb7185"],
  ];
  const avail = L.cw - rightPad - 12;
  const each = Math.min(230, avail / 3);
  const ic = h * 0.3;
  const bh = clamp(h * 0.3, 11, 16);
  const showLabel = each > 120;
  bars.forEach(([icon, label, v, c0, c1], i) => {
    const x = 10 + i * each;
    const low = v < 25;
    const bump = low ? Math.max(0, Math.sin(t * 8)) * 0.15 : 0;
    drawIcon(ctx, icon, x + ic, h / 2, ic * (1 + bump));
    const bx = x + ic * 2 + 6, bw = each - ic * 2 - 16;
    const by = showLabel ? h / 2 - bh / 2 + 5 : h / 2 - bh / 2;
    if (showLabel) {
      ctx.font = `800 ${Math.round(h * 0.22)}px ${FONT}`; ctx.fillStyle = "rgba(252,231,243,0.75)"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText(label, bx + 2, by - 3);
    }
    rr(ctx, bx, by, bw, bh, bh / 2); ctx.fillStyle = "#1a0414"; ctx.fill();
    const fw = Math.max(0, (bw - 4) * clamp(v / 100, 0, 1));
    if (fw > 1) {
      rr(ctx, bx + 2, by + 2, Math.max(bh - 4, fw), bh - 4, (bh - 4) / 2);
      const gr = ctx.createLinearGradient(0, by, 0, by + bh); gr.addColorStop(0, c1); gr.addColorStop(1, c0);
      ctx.fillStyle = low && Math.sin(t * 10) > 0 ? "#fecaca" : gr; ctx.fill();
      rr(ctx, bx + 4, by + 3, Math.max(0, fw - 6), (bh - 4) * 0.3, 2); ctx.fillStyle = "rgba(255,255,255,0.4)"; ctx.fill();
    }
    rr(ctx, bx, by, bw, bh, bh / 2); ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(255,200,225,0.35)"; ctx.stroke();
  });
}

// ------------------------------------------------------- outside window
export function outsideGeom(L, stage) {
  const o = L.out;
  const portrait = L.portrait;
  if (portrait) {
    const s = Math.min(o.h * 0.27, o.w * 0.13);
    const cx = o.w * 0.24, wlF = 0.55;
    const areaX = o.w * 0.45, areaW = o.w - areaX - 10;
    const gap = 8;
    const cs = Math.min((areaW - gap * 2) / 3, o.h * 0.68);
    const rowW = cs * 3 + gap * 2;
    const cardX = areaX + (areaW - rowW) / 2, cardY = (o.h - cs) / 2 - 4;
    return { s, cx, cy: o.h * wlF - s * 0.12, wlF, cs, gap, cardX, cardY, rowW };
  }
  const s = Math.min(o.w * 0.25, o.h * 0.17);
  const wlF = 0.4;
  const gap = 10;
  const cs = Math.min((o.w - 24 - gap * 2) / 3, o.h * 0.24);
  const rowW = cs * 3 + gap * 2;
  const cardX = (o.w - rowW) / 2, cardY = o.h * 0.66;
  void stage;
  return { s, cx: o.w * 0.5, cy: o.h * wlF - s * 0.12, wlF, cs, gap, cardX, cardY, rowW };
}

export function drawOutside(ctx, g, L, t) {
  const o = L.out, save = g.save, stage = save.stage;
  const G = outsideGeom(L, stage);
  ctx.save();
  ctx.translate(o.x, o.y);
  // frame
  rr(ctx, -4, -4, o.w + 8, o.h + 8, 22); ctx.fillStyle = "#9b2c5f"; ctx.fill();
  rr(ctx, 0, 0, o.w, o.h, 18);
  ctx.save(); ctx.clip();
  const wl = drawBackdrop(ctx, stage, o.w, o.h, t, true, G.wlF);
  // creature
  const mouthX = G.cx + G.s * [0.45, 0.65, 0.75, 1.0][stage], mouthY = G.cy + G.s * [0.0, 0.0, -0.45, 0.07][stage];
  ctx.save(); ctx.translate(G.cx, G.cy);
  drawCreature(ctx, stage, G.s, { t, mouth: g.out.mouth, mood: g.out.mood, wiggle: g.out.wiggle, sick: g.out.sick, blink: g.out.blink });
  ctx.restore();
  drawWaterFront(ctx, stage, o.w, o.h, wl, t);
  // spat-out things flying away
  for (const sp of g.out.spits) {
    const k = sp.t / 1.1;
    if (k <= 1) {
      const x = mouthX + k * o.w * 0.35, y = mouthY - Math.sin(k * Math.PI) * o.h * 0.3 + k * k * (wl - mouthY + 10);
      ctx.save(); ctx.translate(x, y); ctx.rotate(sp.t * 8); drawThing(ctx, sp.id, G.s * 0.22, t); ctx.restore();
    } else {
      const k2 = (sp.t - 1.1) / 0.5;
      ctx.beginPath(); ctx.ellipse(mouthX + o.w * 0.35, wl + 10, 8 + k2 * 24, 3 + k2 * 6, 0, 0, TAU);
      ctx.strokeStyle = `rgba(255,255,255,${1 - k2})`; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  // speech
  if (g.out.sayT > 0 && g.out.say) {
    const a = Math.min(1, g.out.sayT * 3);
    const fs = clamp(G.s * 0.28, 11, 18);
    ctx.font = `900 ${fs}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const tw = ctx.measureText(g.out.say).width + 18;
    let bx = clamp(G.cx + G.s * 0.3, tw / 2 + 6, o.w - tw / 2 - 6), by = G.cy - G.s * 1.25 - fs;
    if (by < fs + 26) by = fs + 26;
    ctx.globalAlpha = a;
    rr(ctx, bx - tw / 2, by - fs * 0.85, tw, fs * 1.7, fs * 0.85); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx - 6, by + fs * 0.8); ctx.lineTo(G.cx + G.s * 0.2, by + fs * 1.5); ctx.lineTo(bx + 6, by + fs * 0.8); ctx.fillStyle = "#fff"; ctx.fill();
    ctx.fillStyle = INK; ctx.fillText(g.out.say, bx, by + 1);
    ctx.globalAlpha = 1;
  }
  // stage tag
  const tag = `${STAGES[stage].place} · ${STAGES[stage].name}`;
  const fs = clamp(o.h * 0.075, 10, 13);
  ctx.font = `800 ${fs}px ${FONT}`; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const tw = ctx.measureText(tag).width + 16;
  rr(ctx, 8, 8, tw, fs + 10, (fs + 10) / 2); ctx.fillStyle = "rgba(40,6,32,0.6)"; ctx.fill();
  ctx.fillStyle = "#fce7f3"; ctx.fillText(tag, 16, 8 + (fs + 10) / 2 + 1);
  // growth bar
  const next = STAGES[stage + 1];
  const prevG = STAGES[stage].growth;
  const gk = next ? clamp((save.growth - prevG) / (next.growth - prevG), 0, 1) : 1;
  const gy = o.h - 9, gx = 10, gw = o.w - 20;
  rr(ctx, gx, gy, gw, 5, 2.5); ctx.fillStyle = "rgba(26,4,20,0.55)"; ctx.fill();
  rr(ctx, gx, gy, Math.max(5, gw * gk), 5, 2.5); ctx.fillStyle = save.pendingEvolve ? (Math.sin(t * 8) > 0 ? "#fef08a" : "#a3e635") : "#a3e635"; ctx.fill();
  ctx.font = `800 ${Math.max(9, fs - 2)}px ${FONT}`; ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillText(next ? (save.pendingEvolve ? "Evolving tonight!" : `Growth → ${next.name}`) : "Fully grown legend", o.w - 12, gy - 8);
  // menu cards
  drawMenu(ctx, g, L, G, t, mouthX, mouthY);
  ctx.restore();
  rr(ctx, 0, 0, o.w, o.h, 18); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  rr(ctx, -4, -4, o.w + 8, o.h + 8, 22); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
  ctx.restore();
}

function drawMenu(ctx, g, L, G, t, mouthX, mouthY) {
  const mn = g.menu, o = L.out;
  g.menuRects = [];
  const { cs, gap, cardX, cardY } = G;
  if (mn.state === "open" || mn.state === "eat") {
    mn.options.forEach((id, i) => {
      const x = cardX + i * (cs + gap), y = cardY;
      g.menuRects.push({ x: o.x + x, y: o.y + y, w: cs, h: cs });
      const flying = g.out.flying && g.out.flying.idx === i;
      if (flying) return;
      if (mn.state === "eat") { ctx.globalAlpha = 0.35; }
      const k = easeBack(mn.appear * 2.2 - i * 0.25);
      const hover = mn.hover === i && mn.state === "open";
      const auto = i === 0 && mn.state === "open" && mn.timer < 2.5 && g.tut < 0;
      ctx.save();
      ctx.translate(x + cs / 2, y + cs / 2 + Math.sin(t * 2.5 + i) * 2);
      const sc = k * (hover ? 1.06 : 1) * (auto ? 1 + Math.max(0, Math.sin(t * 10)) * 0.04 : 1);
      ctx.scale(sc, sc);
      drawCard(ctx, g, id, cs, t, i, hover, auto);
      ctx.restore();
      ctx.globalAlpha = 1;
    });
    if (mn.state === "open" && g.tut < 0) {
      const f = clamp(mn.timer / mn.max, 0, 1);
      const bw = G.rowW, bx = cardX, by = cardY + cs + 7;
      rr(ctx, bx, by, bw, 6, 3); ctx.fillStyle = "rgba(26,4,20,0.6)"; ctx.fill();
      rr(ctx, bx, by, Math.max(6, bw * f), 6, 3); ctx.fillStyle = f < 0.3 ? "#fb7185" : f < 0.6 ? "#fde047" : "#86efac"; ctx.fill();
    }
  } else if (!g.over) {
    const fs = clamp(cs * 0.14, 10, 14);
    ctx.font = `800 ${fs}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const dots = ".".repeat(1 + (Math.floor(t * 3) % 3));
    const msg = (g.hunger > 96 ? "Too full" : "Looking for snacks") + dots;
    const tw = ctx.measureText("Looking for snacks...").width + 20;
    rr(ctx, cardX + G.rowW / 2 - tw / 2, cardY + cs / 2 - fs, tw, fs * 2, fs); ctx.fillStyle = "rgba(40,6,32,0.55)"; ctx.fill();
    ctx.fillStyle = "#fce7f3"; ctx.fillText(msg, cardX + G.rowW / 2, cardY + cs / 2 + 1);
  }
  // snack flying into the mouth
  const f = g.out.flying;
  if (f) {
    const i = f.idx;
    const sx = cardX + i * (cs + gap) + cs / 2, sy = cardY + cs / 2;
    const k = clamp(f.t, 0, 1), e = k * k * (3 - 2 * k);
    const x = sx + (mouthX - sx) * e, y = sy + (mouthY - sy) * e - Math.sin(k * Math.PI) * cs * 0.6;
    ctx.save(); ctx.translate(x, y); ctx.rotate(k * 4);
    const sc = (1 - e * 0.7);
    drawSnack(ctx, f.id, cs * 0.3 * sc, t);
    ctx.restore();
  }
}

function drawCard(ctx, g, id, cs, t, i, hover, auto) {
  const h = cs / 2;
  rr(ctx, -h + 1, -h + 5, cs, cs, cs * 0.16); ctx.fillStyle = "rgba(26,4,20,0.4)"; ctx.fill();
  ctx.save();
  rr(ctx, -h, -h, cs, cs, cs * 0.16);
  const bg = ctx.createLinearGradient(0, -h, 0, h);
  bg.addColorStop(0, hover ? "#ffffff" : "#fff5f8"); bg.addColorStop(1, hover ? "#fce7f3" : "#fbcfe8");
  ctx.fillStyle = bg; ctx.fill();
  ctx.restore();
  rr(ctx, -h, -h, cs, cs, cs * 0.16);
  ctx.lineWidth = auto ? 4 : 2.5; ctx.strokeStyle = auto ? "#f59e0b" : INK; ctx.stroke();
  // icon
  ctx.save(); ctx.translate(0, -cs * 0.08);
  drawSnack(ctx, id, cs * 0.27, t);
  ctx.restore();
  // name
  const name = SNACKS[id].name;
  let fs = cs * 0.13;
  ctx.font = `900 ${fs}px ${FONT}`;
  const mw = cs * 0.9;
  const w = ctx.measureText(name).width;
  if (w > mw) { fs *= mw / w; ctx.font = `900 ${fs}px ${FONT}`; }
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = INK;
  ctx.fillText(name, 0, h - cs * 0.12);
  // key badge
  const kr = cs * 0.1;
  ctx.beginPath(); ctx.arc(-h + kr + 4, -h + kr + 4, kr, 0, TAU); ctx.fillStyle = INK; ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = `900 ${kr * 1.3}px ${FONT}`; ctx.fillText(String(i + 1), -h + kr + 4, -h + kr + 5);
  // contents (only once Bellow has eaten it before)
  const seen = g.save.seen["s:" + id];
  const pr = cs * 0.045;
  let px = h - pr - 5;
  if (seen) {
    const s = SNACKS[id];
    const cats = [...new Set(s.gives.map(([tid]) => THINGS[tid].cat))];
    if (s.mon) cats.push("mon");
    for (const c of cats.reverse()) {
      ctx.beginPath(); ctx.arc(px, -h + pr + 5, pr, 0, TAU);
      ctx.fillStyle = c === "mon" ? "#ef4444" : CAT_COL[c]; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = INK; ctx.stroke();
      if (c === "mon") { ctx.fillStyle = "#fff"; ctx.font = `900 ${pr * 1.6}px ${FONT}`; ctx.fillText("!", px, -h + pr + 5.5); }
      px -= pr * 2.4;
    }
  } else {
    ctx.fillStyle = "rgba(59,13,46,0.45)"; ctx.font = `900 ${cs * 0.11}px ${FONT}`; ctx.fillText("?", px - 1, -h + pr + 6);
  }
  if (auto) {
    ctx.font = `900 ${cs * 0.1}px ${FONT}`;
    const tx = "Bellow's pick";
    const tw = ctx.measureText(tx).width + 10;
    rr(ctx, -tw / 2, -h - cs * 0.1, tw, cs * 0.15, cs * 0.07); ctx.fillStyle = "#f59e0b"; ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillText(tx, 0, -h - cs * 0.025);
  }
}

// --------------------------------------------------------------- scenes
export function drawTitleScene(ctx, cw, ch, t, stage) {
  ctx.save();
  const wl = drawBackdrop(ctx, stage, cw, ch, t, true, 0.62);
  const s = Math.min(cw * 0.17, ch * 0.16);
  ctx.save(); ctx.translate(cw * 0.5, wl - s * 0.12);
  const mood = Math.sin(t * 0.7) > 0.6 ? "happy" : "neutral";
  drawCreature(ctx, stage, s, { t, mouth: Math.max(0, Math.sin(t * 1.1)) > 0.95 ? 0.6 : 0, mood, wiggle: 0.15, blink: (t % 4) < 0.15 ? 1 : 0 });
  ctx.restore();
  drawWaterFront(ctx, stage, cw, ch, wl, t);
  const vg = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.3, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
  vg.addColorStop(0, "rgba(40,6,32,0)"); vg.addColorStop(1, "rgba(40,6,32,0.6)");
  ctx.fillStyle = vg; ctx.fillRect(0, 0, cw, ch);
  ctx.restore();
}

export function drawEvolveScene(ctx, cw, ch, t, from, to) {
  const bg = ctx.createRadialGradient(cw / 2, ch * 0.45, 10, cw / 2, ch * 0.45, Math.max(cw, ch) * 0.8);
  bg.addColorStop(0, "#7e22ce"); bg.addColorStop(0.6, "#3b0764"); bg.addColorStop(1, "#1a0414");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
  const cx = cw / 2, cy = ch * 0.42;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.25);
  for (let i = 0; i < 16; i++) {
    ctx.rotate(TAU / 16);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.max(cw, ch), -40); ctx.lineTo(Math.max(cw, ch), 40); ctx.closePath();
    ctx.fillStyle = i % 2 ? "rgba(253,224,71,0.08)" : "rgba(244,114,182,0.08)"; ctx.fill();
  }
  ctx.restore();
  const s = Math.min(cw * 0.16, ch * 0.17);
  const T = 2.4;
  ctx.save(); ctx.translate(cx, cy);
  if (t < T) {
    const k = t / T;
    const flick = Math.sin(t * (6 + k * 40)) > 0;
    ctx.scale(1 + Math.sin(t * 20) * 0.04 * k, 1 - Math.sin(t * 20) * 0.04 * k);
    drawCreature(ctx, flick && k > 0.4 ? to : from, s * (1 + k * 0.15), { t, mood: "happy", wiggle: k });
  } else {
    const k = Math.min(1, (t - T) / 0.6);
    const sc = easeBack(k);
    ctx.scale(sc, sc);
    drawCreature(ctx, to, s * 1.1, { t, mood: "happy", wiggle: Math.max(0, 1 - (t - T) * 0.4), mouth: t - T < 1 ? 0.6 : 0 });
  }
  ctx.restore();
  // a little sea for Bellow to sit in
  const wy = cy + s * 0.32;
  ctx.beginPath(); ctx.moveTo(0, ch);
  for (let i = 0; i <= 40; i++) { const x = (i / 40) * cw; ctx.lineTo(x, wy + Math.sin(i * 0.7 + t * 2) * s * 0.05); }
  ctx.lineTo(cw, ch); ctx.closePath();
  const wg = ctx.createLinearGradient(0, wy, 0, ch); wg.addColorStop(0, "rgba(56,189,248,0.75)"); wg.addColorStop(1, "rgba(30,27,75,0.9)");
  ctx.fillStyle = wg; ctx.fill();
  ctx.beginPath(); for (let i = 0; i <= 40; i++) { const x = (i / 40) * cw, y = wy + Math.sin(i * 0.7 + t * 2) * s * 0.05; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 3; ctx.stroke();
  if (t > T - 0.3 && t < T + 0.8) {
    const k = t < T ? (t - (T - 0.3)) / 0.3 : 1 - (t - T) / 0.8;
    ctx.fillStyle = `rgba(255,255,255,${clamp(k, 0, 1)})`; ctx.fillRect(0, 0, cw, ch);
  }
  if (t > T) {
    // confetti
    for (let i = 0; i < 70; i++) {
      const a = i * 2.39996, sp = 0.4 + (i % 7) * 0.13;
      const tt = t - T;
      const x = cx + Math.cos(a) * tt * sp * cw * 0.35;
      const y = cy + Math.sin(a) * tt * sp * ch * 0.25 + tt * tt * 60;
      if (y > ch + 20) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(tt * 4 + i);
      ctx.fillStyle = ["#f472b6", "#fde047", "#5eead4", "#a78bfa", "#fb923c"][i % 5];
      ctx.fillRect(-5, -3, 10, 6);
      ctx.restore();
    }
  }
}

// ------------------------------------------------------------ shop icons
export function drawUpgradeIcon(ctx, id, r, t = 0) {
  ctx.save();
  const lw = Math.max(1.5, r * 0.1);
  if (id === "pool") {
    ctx.beginPath(); ctx.moveTo(-r, -r * 0.2); ctx.quadraticCurveTo(-r, r * 0.9, 0, r * 0.9); ctx.quadraticCurveTo(r, r * 0.9, r, -r * 0.2); ctx.closePath();
    ctx.fillStyle = "#be185d"; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.85, r * 0.05); ctx.quadraticCurveTo(-r * 0.8, r * 0.75, 0, r * 0.75); ctx.quadraticCurveTo(r * 0.8, r * 0.75, r * 0.85, r * 0.05); ctx.closePath();
    ctx.fillStyle = "#a3e635"; ctx.fill();
    for (const [x, y, s] of [[-0.3, -0.35, 0.12], [0.2, -0.6, 0.09], [0.05, -0.15, 0.08]]) { ctx.beginPath(); ctx.arc(x * r, y * r, s * r, 0, TAU); ctx.strokeStyle = "#d9f99d"; ctx.lineWidth = lw * 0.6; ctx.stroke(); }
  } else if (id === "fins") {
    ctx.beginPath(); ctx.moveTo(-r * 0.8, r * 0.6); ctx.quadraticCurveTo(-r * 0.6, -r * 0.9, r * 0.8, -r * 0.7); ctx.quadraticCurveTo(r * 0.2, -r * 0.1, r * 0.6, r * 0.6); ctx.closePath();
    const g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, "#99f6e4"); g.addColorStop(1, "#0d9488");
    ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
    ctx.strokeStyle = "rgba(59,13,46,0.4)"; ctx.lineWidth = lw * 0.6;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-r * 0.5 + i * r * 0.4, r * 0.5); ctx.lineTo(-r * 0.1 + i * r * 0.35, -r * 0.5); ctx.stroke(); }
  } else if (id === "magnet") {
    ctx.lineCap = "butt";
    ctx.beginPath(); ctx.arc(0, -r * 0.05, r * 0.6, Math.PI, 0); ctx.lineWidth = r * 0.5; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -r * 0.05, r * 0.6, Math.PI, 0); ctx.lineWidth = r * 0.34; ctx.strokeStyle = "#ef4444"; ctx.stroke();
    for (const s of [-1, 1]) { ctx.fillStyle = INK; ctx.fillRect(s * r * 0.6 - r * 0.25, -r * 0.08, r * 0.5, r * 0.75); ctx.fillStyle = "#e5e7eb"; ctx.fillRect(s * r * 0.6 - r * 0.17, r * 0.3, r * 0.34, r * 0.3); ctx.fillStyle = "#ef4444"; ctx.fillRect(s * r * 0.6 - r * 0.17, -r * 0.05, r * 0.34, r * 0.33); }
    ctx.save(); ctx.translate(0, r * 0.55); drawThing(ctx, "coin", r * 0.25, t); ctx.restore();
  } else if (id === "gland") {
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.7, r * 0.85, 0, 0, TAU);
    const g = ctx.createRadialGradient(-r * 0.2, -r * 0.3, 1, 0, 0, r);
    g.addColorStop(0, "#ecfccb"); g.addColorStop(0.5, "#a3e635"); g.addColorStop(1, "#3f6212");
    ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
    shine(ctx, -r * 0.25, -r * 0.45, r * 0.18, r * 0.09);
    ctx.fillStyle = "#d9f99d"; ctx.beginPath(); ctx.ellipse(r * 0.1, r * 0.95, r * 0.1, r * 0.16, 0, 0, TAU); ctx.fill();
  } else if (id === "conveyor") {
    ctx.beginPath(); rr(ctx, -r, r * 0.2, r * 2, r * 0.6, r * 0.2); ctx.fillStyle = "#e56b93"; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
    ctx.strokeStyle = "#fce7f3"; ctx.lineWidth = lw * 0.9; ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) { const x = -r * 0.8 + i * r * 0.32, a = -Math.PI / 2 + 0.5 + Math.sin(t * 6 - i) * 0.3; ctx.beginPath(); ctx.moveTo(x, r * 0.2); ctx.lineTo(x + Math.cos(a) * r * 0.55, r * 0.2 + Math.sin(a) * r * 0.55); ctx.stroke(); }
    ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(r * 0.5, -r * 0.75); ctx.lineTo(r * 0.95, -r * 0.55); ctx.lineTo(r * 0.5, -r * 0.35); ctx.fill();
    ctx.fillRect(-r * 0.6, -r * 0.6, r * 1.1, r * 0.1);
  } else if (id === "immune") {
    const c = { x: 0, y: 0, r: r * 0.75, a: 0 };
    drawCell(ctx, c, t);
    ctx.save(); ctx.translate(r * 0.7, -r * 0.6); star(ctx, r * 0.25, "#fde047"); ctx.restore();
  } else if (id === "valve") {
    const g = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 1, 0, 0, r);
    g.addColorStop(0, "#f9a8d4"); g.addColorStop(1, "#9d174d");
    ctx.beginPath(); ctx.arc(0, 0, r * 0.85, 0, TAU); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.25, 0, TAU); ctx.fillStyle = "#1a0414"; ctx.fill();
    ctx.strokeStyle = "rgba(59,13,46,0.55)"; ctx.lineWidth = lw * 0.6;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25); ctx.lineTo(Math.cos(a + 0.2) * r * 0.8, Math.sin(a + 0.2) * r * 0.8); ctx.stroke(); }
  }
  ctx.restore();
}

export { DAY_LENGTH, WORLD_H };
