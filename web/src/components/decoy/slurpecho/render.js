// Slurp Echo — board renderer (canvas 2D). Everything is drawn in code.
import { T, ALIVE, DEAD, SUNK, DIRS, ventActive, isOpenAt } from "./engine.js";
import { PAL, CH, ECHO, hash, roundRect, glow, drawBlob, drawGooDrop } from "./art.js";

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
const lerp = (a, b, p) => a + (b - a) * p;

export const WALL_H = 0.32; // wall height, in tiles

// ---------- layout ----------
export function computeView(L, cw, ch, top, bottom) {
  const availW = cw - 24;
  const availH = ch - top - bottom - 16;
  const s = Math.max(14, Math.floor(Math.min(availW / L.w, availH / (L.h + WALL_H), 128)));
  const bw = s * L.w, bh = s * (L.h + WALL_H);
  const ox = Math.round((cw - bw) / 2);
  const oy = Math.round(top + 8 + (availH - bh) / 2 + s * WALL_H);
  return { s, ox, oy, cw, ch, top, bottom };
}

// ---------- animation bookkeeping ----------
export function makeAnim(prevW, W, events, now, dur, kind = "step") {
  const paths = [];
  const bumps = [];
  const n = W.pos.length;
  for (let k = 0; k < n; k++) {
    const p0 = prevW && k < prevW.pos.length ? prevW.pos[k] : W.pos[k];
    paths.push([p0]);
    bumps.push(-1);
  }
  const crateMoves = [];
  if (events) {
    for (const e of events) {
      if ((e.type === "move" || e.type === "slide") && paths[e.k]) paths[e.k].push(e.to);
      if (e.type === "bump" && bumps[e.k] !== undefined) bumps[e.k] = e.d;
      if (e.type === "push" || e.type === "cratefill") crateMoves.push(e);
    }
  } else {
    for (let k = 0; k < n; k++) if (paths[k][0] !== W.pos[k]) paths[k].push(W.pos[k]);
  }
  return { prevW, start: now, dur, paths, bumps, crateMoves, kind, events: events || [] };
}

function animP(G, now) {
  const a = G.anim;
  if (!a) return 1;
  return clamp01((now - a.start) / a.dur);
}

function actorDisplay(G, k, now) {
  const { L, W } = G;
  const a = G.anim;
  const p = animP(G, now);
  let x, y, sq = 0, dir = G.facing[k] ?? 2;
  const path = a && a.paths[k] ? a.paths[k] : [W.pos[k]];
  if (path.length > 1 && p < 1) {
    const e = ease(p) * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(e));
    const f = e - i;
    const A = path[i], B = path[i + 1];
    x = lerp(A % L.w, B % L.w, f);
    y = lerp(Math.floor(A / L.w), Math.floor(B / L.w), f);
    sq = -0.55 * Math.sin(Math.PI * p);
    if (p > 0.72) sq += 0.45 * Math.sin(((p - 0.72) / 0.28) * Math.PI);
  } else {
    const P = W.pos[k];
    x = P % L.w;
    y = Math.floor(P / L.w);
    if (a && a.bumps[k] >= 0 && p < 1) {
      const d = DIRS[a.bumps[k]];
      const o = Math.sin(Math.PI * p) * 0.17;
      x += d[0] * o;
      y += d[1] * o;
      sq = 0.35 * Math.sin(Math.PI * p);
    }
  }
  return { x, y, sq, dir };
}

// ---------- static base (background + floor level) ----------
export function buildBase(G, dpr) {
  const { L, view } = G;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(view.cw * dpr));
  c.height = Math.max(1, Math.round(view.ch * dpr));
  const ctx = c.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBackdrop(ctx, view.cw, view.ch, G.hue ?? 190);
  const { s, ox, oy } = view;
  // soft light pool under the board
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  glow(ctx, ox + (L.w * s) / 2, oy + (L.h * s) / 2, Math.max(L.w, L.h) * s * 0.75, "rgba(40,120,140,0.16)");
  ctx.restore();
  for (let y = 0; y < L.h; y++) {
    for (let x = 0; x < L.w; x++) {
      const i = y * L.w + x;
      const t = L.tile[i];
      if (t === T.VOID || t === T.WALL) continue;
      const px = ox + x * s, py = oy + y * s;
      if (t === T.PIT || t === T.GEL || t === T.BRIDGE) drawHole(ctx, L, i, px, py, s, t === T.GEL);
      else drawFloor(ctx, i, px, py, s);
      if (t === T.FLOW) drawTrough(ctx, L, i, px, py, s);
      if (i === L.start) {
        ctx.strokeStyle = "rgba(157,255,181,0.22)";
        ctx.lineWidth = Math.max(1, s * 0.035);
        ctx.setLineDash([s * 0.08, s * 0.07]);
        ctx.beginPath();
        ctx.arc(px + s / 2, py + s / 2, s * 0.33, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (t === T.VENT) drawVentBase(ctx, px, py, s);
      if (t === T.EXIT) drawDrainBase(ctx, px, py, s);
    }
  }
  return c;
}

export function drawBackdrop(ctx, w, h, hue = 190) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, PAL.bg1);
  g.addColorStop(1, PAL.bg0);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // distant pipe silhouettes
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (let k = 0; k < 9; k++) {
    const y = hash(k + hue) * h;
    const thick = 6 + hash(k * 3.1) * 16;
    ctx.fillStyle = `hsla(${hue + 30 * hash(k * 7)}, 40%, ${10 + hash(k) * 6}%, 1)`;
    ctx.fillRect(0, y, w, thick);
    ctx.fillStyle = "rgba(120,200,255,0.05)";
    ctx.fillRect(0, y, w, 2);
    for (let j = 0; j < 6; j++) {
      const x = hash(k * 13 + j) * w;
      ctx.fillStyle = `hsla(${hue}, 35%, 16%, 1)`;
      ctx.fillRect(x - 3, y - 3, 8, thick + 6);
    }
  }
  for (let k = 0; k < 6; k++) {
    const x = hash(k * 5.3 + hue) * w;
    const thick = 8 + hash(k * 9.7) * 14;
    ctx.fillStyle = `hsla(${hue + 20}, 38%, 11%, 1)`;
    ctx.fillRect(x, 0, thick, h);
  }
  ctx.restore();
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,8,0.6)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

function drawFloor(ctx, i, px, py, s) {
  const g = ctx.createLinearGradient(px, py, px, py + s);
  const alt = hash(i) > 0.5;
  g.addColorStop(0, alt ? "#22495a" : "#204556");
  g.addColorStop(1, alt ? "#183846" : "#173542");
  ctx.fillStyle = PAL.floorEdge;
  ctx.fillRect(px, py, s, s);
  ctx.fillStyle = g;
  roundRect(ctx, px + 1, py + 1, s - 2, s - 2, s * 0.08);
  ctx.fill();
  ctx.fillStyle = PAL.floorHi;
  ctx.fillRect(px + s * 0.08, py + 1.5, s * 0.84, Math.max(1, s * 0.025));
  // rivets
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  const r = Math.max(0.8, s * 0.035);
  for (const [dx, dy] of [[0.14, 0.14], [0.86, 0.14], [0.14, 0.86], [0.86, 0.86]]) {
    ctx.beginPath();
    ctx.arc(px + dx * s, py + dy * s + 0.6, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(160,220,230,0.16)";
  for (const [dx, dy] of [[0.14, 0.14], [0.86, 0.14], [0.14, 0.86], [0.86, 0.86]]) {
    ctx.beginPath();
    ctx.arc(px + dx * s, py + dy * s, r * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  // grime + seams
  const h1 = hash(i * 3.7);
  if (h1 > 0.6) {
    ctx.fillStyle = "rgba(10,25,30,0.35)";
    ctx.beginPath();
    ctx.ellipse(px + s * (0.3 + hash(i * 1.3) * 0.4), py + s * (0.3 + hash(i * 2.1) * 0.4), s * 0.16, s * 0.1, hash(i) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (h1 < 0.18) {
    ctx.strokeStyle = "rgba(0,0,0,0.3)";
    ctx.lineWidth = Math.max(1, s * 0.03);
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(px + s * 0.35, py + s * (0.38 + k * 0.12));
      ctx.lineTo(px + s * 0.65, py + s * (0.38 + k * 0.12));
      ctx.stroke();
    }
  }
}

function drawHole(ctx, L, i, px, py, s, gel) {
  ctx.fillStyle = PAL.floorEdge;
  ctx.fillRect(px, py, s, s);
  const g = ctx.createLinearGradient(px, py, px, py + s);
  if (gel) {
    g.addColorStop(0, "#1a0b2c");
    g.addColorStop(1, "#2c0f45");
  } else {
    g.addColorStop(0, "#02040a");
    g.addColorStop(1, "#0b1326");
  }
  ctx.fillStyle = g;
  roundRect(ctx, px + s * 0.04, py + s * 0.04, s * 0.92, s * 0.92, s * 0.1);
  ctx.fill();
  // inner lip (depth)
  ctx.fillStyle = gel ? "rgba(90,30,120,0.6)" : "rgba(30,50,70,0.7)";
  ctx.fillRect(px + s * 0.06, py + s * 0.04, s * 0.88, s * 0.16);
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.fillRect(px + s * 0.06, py + s * 0.2, s * 0.88, s * 0.05);
}

function drawTrough(ctx, L, i, px, py, s) {
  const d = L.ch[i];
  const horiz = d === 1 || d === 3;
  ctx.fillStyle = "#0b2a33";
  if (horiz) roundRect(ctx, px, py + s * 0.22, s, s * 0.56, s * 0.12);
  else roundRect(ctx, px + s * 0.22, py, s * 0.56, s, s * 0.12);
  ctx.fill();
  ctx.fillStyle = "rgba(40,170,190,0.28)";
  if (horiz) ctx.fillRect(px, py + s * 0.3, s, s * 0.4);
  else ctx.fillRect(px + s * 0.3, py, s * 0.4, s);
}

function drawVentBase(ctx, px, py, s) {
  const cx = px + s / 2, cy = py + s / 2;
  ctx.fillStyle = "#0a1418";
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#3d5560";
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.stroke();
  ctx.strokeStyle = "#22343c";
  ctx.lineWidth = Math.max(1, s * 0.04);
  for (let k = -2; k <= 2; k++) {
    ctx.beginPath();
    const yy = cy + k * s * 0.12;
    const hw = Math.sqrt(Math.max(0, (s * 0.33) ** 2 - (k * s * 0.12) ** 2));
    ctx.moveTo(cx - hw, yy);
    ctx.lineTo(cx + hw, yy);
    ctx.stroke();
  }
}

function drawDrainBase(ctx, px, py, s) {
  const cx = px + s / 2, cy = py + s / 2;
  ctx.fillStyle = "#24404a";
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.44, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.38);
  g.addColorStop(0, "#000207");
  g.addColorStop(1, "#06222a");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.37, 0, Math.PI * 2);
  ctx.fill();
}

// ---------- walls ----------
function drawWall(ctx, L, x, y, s, ox, oy, now) {
  const i = y * L.w + x;
  const px = ox + x * s, py = oy + y * s;
  const d = s * WALL_H;
  const below = y + 1 < L.h ? L.tile[i + L.w] : T.VOID;
  const openBelow = below !== T.WALL;
  const isEdge = (j) => j < 0 || L.tile[j] !== T.WALL;
  const nU = y > 0 ? L.tile[i - L.w] : T.VOID;
  const nearFloor = [i - 1, i + 1, i - L.w, i + L.w, i - L.w - 1, i - L.w + 1, i + L.w - 1, i + L.w + 1].some(
    (j) => j >= 0 && j < L.n && L.tile[j] !== T.WALL && L.tile[j] !== T.VOID && Math.abs((j % L.w) - x) <= 1,
  );
  if (!nearFloor) return; // deep rock: leave it open so the board follows its corridors
  // front face
  if (openBelow) {
    const g = ctx.createLinearGradient(0, py + s - d, 0, py + s);
    g.addColorStop(0, PAL.wallFront);
    g.addColorStop(1, PAL.wallFrontLo);
    ctx.fillStyle = g;
    ctx.fillRect(px, py + s - d, s + 0.5, d + 0.5);
    // horizontal pipe on some fronts
    if (hash(i * 1.7) > 0.45) {
      const copper = hash(i * 2.9) > 0.6;
      const yy = py + s - d * 0.55;
      ctx.fillStyle = copper ? PAL.copper : PAL.pipe;
      ctx.fillRect(px, yy - d * 0.16, s + 0.5, d * 0.32);
      ctx.fillStyle = copper ? PAL.copperHi : PAL.pipeHi;
      ctx.fillRect(px, yy - d * 0.14, s + 0.5, Math.max(1, d * 0.08));
      if (hash(i * 4.3) > 0.5) {
        ctx.fillStyle = copper ? "#7d4a24" : "#1f565d";
        ctx.fillRect(px + s * 0.42, yy - d * 0.26, s * 0.14, d * 0.52);
      }
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.04)";
      ctx.fillRect(px + s * 0.2, py + s - d * 0.7, s * 0.6, Math.max(1, d * 0.12));
    }
  }
  // top face
  const g2 = ctx.createLinearGradient(0, py - d, 0, py + s - d);
  g2.addColorStop(0, PAL.wallTopHi);
  g2.addColorStop(1, PAL.wallTop);
  ctx.fillStyle = g2;
  ctx.fillRect(px, py - d, s + 0.5, s + 0.5);
  // bevel highlights on exposed edges
  ctx.fillStyle = "rgba(170,200,255,0.18)";
  if (isEdge(y > 0 ? i - L.w : -1) && nU !== T.WALL) ctx.fillRect(px, py - d, s, Math.max(1, s * 0.05));
  if (x > 0 && isEdge(i - 1)) ctx.fillRect(px, py - d, Math.max(1, s * 0.04), s);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  if (x < L.w - 1 && isEdge(i + 1)) ctx.fillRect(px + s - Math.max(1, s * 0.04), py - d, Math.max(1, s * 0.04), s);
  // roof details: panel seam, bolts, a blinking lamp now and then
  const h = hash(i * 9.1);
  if (h > 0.82) {
    const on = Math.sin(now / 600 + i) > 0.2;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glow(ctx, px + s * 0.5, py - d + s * 0.5, s * 0.3, on ? "rgba(90,255,210,0.5)" : "rgba(90,255,210,0.12)");
    ctx.restore();
    ctx.fillStyle = on ? "#a8fff0" : "#2c6a66";
    ctx.beginPath();
    ctx.arc(px + s * 0.5, py - d + s * 0.5, s * 0.06, 0, Math.PI * 2);
    ctx.fill();
  } else if (h > 0.62) {
    // a small roof grille
    ctx.fillStyle = "rgba(8,14,32,0.55)";
    for (let k = 0; k < 3; k++) ctx.fillRect(px + s * 0.3, py - d + s * (0.36 + k * 0.12), s * 0.4, Math.max(1, s * 0.05));
  } else if (h < 0.12) {
    ctx.fillStyle = "rgba(8,14,32,0.5)";
    for (const [a, b] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) {
      ctx.beginPath();
      ctx.arc(px + s * a, py - d + s * b, Math.max(1, s * 0.04), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---------- dynamic tiles ----------
function drawPlate(ctx, px, py, s, ch, press) {
  const c = CH[ch];
  const inset = s * (0.16 + press * 0.04);
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  roundRect(ctx, px + s * 0.12, py + s * 0.14, s * 0.76, s * 0.76, s * 0.12);
  ctx.fill();
  const g = ctx.createLinearGradient(0, py + inset, 0, py + s - inset);
  g.addColorStop(0, press > 0.5 ? c.main : "#3b4b5e");
  g.addColorStop(1, press > 0.5 ? c.deep : "#232f40");
  ctx.fillStyle = g;
  roundRect(ctx, px + inset, py + inset - (1 - press) * s * 0.05, s - inset * 2, s - inset * 2, s * 0.1);
  ctx.fill();
  ctx.strokeStyle = c.main;
  ctx.globalAlpha = 0.5 + press * 0.5;
  ctx.lineWidth = Math.max(1.2, s * 0.045);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (press > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glow(ctx, px + s / 2, py + s / 2, s * 0.75, c.glow + (0.35 * press).toFixed(3) + ")");
    ctx.restore();
  }
}

function drawLever(ctx, px, py, s, ch, state) {
  const c = CH[ch];
  const cx = px + s / 2, cy = py + s * 0.62;
  ctx.fillStyle = "#0e1a22";
  roundRect(ctx, px + s * 0.2, py + s * 0.48, s * 0.6, s * 0.3, s * 0.08);
  ctx.fill();
  ctx.strokeStyle = c.main;
  ctx.lineWidth = Math.max(1, s * 0.03);
  ctx.stroke();
  const ang = lerp(-0.75, 0.75, state);
  const L2 = s * 0.42;
  const tx = cx + Math.sin(ang) * L2, ty = cy - Math.cos(ang) * L2;
  ctx.strokeStyle = "#9fb4c8";
  ctx.lineWidth = Math.max(2, s * 0.07);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.fillStyle = state > 0.5 ? c.main : c.deep;
  ctx.beginPath();
  ctx.arc(tx, ty, s * 0.1, 0, Math.PI * 2);
  ctx.fill();
  if (state > 0.5) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glow(ctx, tx, ty, s * 0.4, c.glow + "0.4)");
    ctx.restore();
  }
}

function drawDoor(ctx, px, py, s, ch, open, inv, now) {
  const c = CH[ch];
  const d = s * WALL_H * 1.2;
  // slot in the floor
  ctx.fillStyle = "#081016";
  ctx.fillRect(px + s * 0.06, py + s * 0.3, s * 0.88, s * 0.4);
  ctx.fillStyle = c.main;
  ctx.globalAlpha = 0.25 + 0.35 * open;
  ctx.fillRect(px + s * 0.06, py + s * 0.3, s * 0.88, Math.max(1, s * 0.03));
  ctx.fillRect(px + s * 0.06, py + s * 0.67, s * 0.88, Math.max(1, s * 0.03));
  ctx.globalAlpha = 1;
  const h = (1 - open) * (s * 0.62 + d);
  if (h > 0.5) {
    const top = py + s * 0.7 - h;
    ctx.save();
    ctx.beginPath();
    ctx.rect(px - 2, py - d - 2, s + 4, s * 0.7 + d + 2);
    ctx.clip();
    // front
    const g = ctx.createLinearGradient(0, top, 0, top + h);
    g.addColorStop(0, inv ? "#3a2a4e" : "#2c3f5f");
    g.addColorStop(1, inv ? "#1d1530" : "#17233b");
    ctx.fillStyle = g;
    ctx.fillRect(px + s * 0.08, top + s * 0.16, s * 0.84, h);
    // top face
    ctx.fillStyle = inv ? "#5a4278" : "#40597f";
    ctx.fillRect(px + s * 0.08, top, s * 0.84, s * 0.18);
    // glowing stripes
    ctx.fillStyle = c.main;
    if (inv) {
      // valve wheel emblem
      const cx = px + s / 2, cy = top + s * 0.16 + Math.min(h - s * 0.1, s * 0.32);
      ctx.strokeStyle = c.main;
      ctx.lineWidth = Math.max(1.2, s * 0.05);
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.15, 0, Math.PI * 2);
      ctx.stroke();
      const r = now / 900;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(r + (k * Math.PI * 2) / 3) * s * 0.15, cy + Math.sin(r + (k * Math.PI * 2) / 3) * s * 0.15);
        ctx.stroke();
      }
    } else {
      for (let k = 0; k < 3; k++) {
        const yy = top + s * 0.26 + k * s * 0.13;
        if (yy < top + h + s * 0.1) ctx.fillRect(px + s * 0.16, yy, s * 0.68, Math.max(1, s * 0.045));
      }
    }
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glow(ctx, px + s / 2, py + s * 0.4, s * 0.6, c.glow + "0.18)");
    ctx.restore();
  }
}

function drawBridge(ctx, L, i, px, py, s, ch, out) {
  const c = CH[ch];
  const horiz = (i % L.w > 0 && L.tile[i - 1] !== T.WALL) || (i % L.w < L.w - 1 && L.tile[i + 1] !== T.WALL);
  ctx.save();
  if (out > 0.01) {
    ctx.fillStyle = "#4a5b6e";
    if (horiz) {
      const w = s * out;
      ctx.fillRect(px, py + s * 0.18, w, s * 0.64);
      ctx.fillStyle = "#2d3a4a";
      for (let k = 0; k < 5; k++) ctx.fillRect(px + (k * s) / 5, py + s * 0.18, 1.2, s * 0.64);
      ctx.fillStyle = c.main;
      ctx.fillRect(px, py + s * 0.18, w, Math.max(1, s * 0.04));
      ctx.fillRect(px, py + s * 0.78, w, Math.max(1, s * 0.04));
    } else {
      const h = s * out;
      ctx.fillRect(px + s * 0.18, py, s * 0.64, h);
      ctx.fillStyle = "#2d3a4a";
      for (let k = 0; k < 5; k++) ctx.fillRect(px + s * 0.18, py + (k * s) / 5, s * 0.64, 1.2);
      ctx.fillStyle = c.main;
      ctx.fillRect(px + s * 0.18, py, Math.max(1, s * 0.04), h);
      ctx.fillRect(px + s * 0.78, py, Math.max(1, s * 0.04), h);
    }
  }
  // housing lights
  ctx.fillStyle = c.main;
  ctx.globalAlpha = 0.5 + out * 0.5;
  ctx.beginPath();
  if (horiz) ctx.arc(px + s * 0.05, py + s * 0.5, s * 0.05, 0, Math.PI * 2);
  else ctx.arc(px + s * 0.5, py + s * 0.05, s * 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCrate(ctx, cx, cy, s, sunk) {
  const w = s * 0.78;
  const d = sunk ? 0 : s * 0.2;
  const x = cx - w / 2, y = cy - w / 2 + s * 0.06;
  if (!sunk) {
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(x + 2, y + w - d * 0.2, w, s * 0.1);
    ctx.fillStyle = "#3d2818";
    ctx.fillRect(x, y + w - d, w, d);
    ctx.fillStyle = PAL.copper;
    ctx.fillRect(x + w * 0.1, y + w - d, w * 0.08, d);
    ctx.fillRect(x + w * 0.82, y + w - d, w * 0.08, d);
  }
  const top = y - d;
  ctx.fillStyle = sunk ? "#3a2a1c" : "#7a5634";
  ctx.fillRect(x, top, w, w);
  ctx.strokeStyle = sunk ? "#22170f" : "#4a321e";
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.strokeRect(x + ctx.lineWidth / 2, top + ctx.lineWidth / 2, w - ctx.lineWidth, w - ctx.lineWidth);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.12, top + w * 0.12);
  ctx.lineTo(x + w * 0.88, top + w * 0.88);
  ctx.moveTo(x + w * 0.88, top + w * 0.12);
  ctx.lineTo(x + w * 0.12, top + w * 0.88);
  ctx.stroke();
  ctx.fillStyle = sunk ? "rgba(0,0,0,0.25)" : "rgba(255,220,170,0.18)";
  ctx.fillRect(x, top, w, Math.max(1, s * 0.04));
  if (!sunk) {
    ctx.fillStyle = PAL.copperHi;
    for (const [a, b] of [[0.08, 0.08], [0.92, 0.08], [0.08, 0.92], [0.92, 0.92]]) {
      ctx.beginPath();
      ctx.arc(x + w * a, top + w * b, s * 0.03, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawMembrane(ctx, px, py, s, now) {
  const d = s * WALL_H;
  ctx.save();
  // posts
  ctx.fillStyle = "#3c2c5c";
  ctx.fillRect(px, py - d * 0.6, s * 0.1, s * 0.85 + d * 0.6);
  ctx.fillRect(px + s * 0.9, py - d * 0.6, s * 0.1, s * 0.85 + d * 0.6);
  const g = ctx.createLinearGradient(px, 0, px + s, 0);
  const ph = (now / 1400) % 1;
  g.addColorStop(0, "rgba(190,140,255,0.15)");
  g.addColorStop(clamp01(ph), "rgba(220,190,255,0.45)");
  g.addColorStop(1, "rgba(150,110,255,0.15)");
  ctx.fillStyle = g;
  ctx.fillRect(px + s * 0.1, py - d * 0.5, s * 0.8, s * 0.8 + d * 0.5);
  ctx.strokeStyle = "rgba(230,210,255,0.45)";
  ctx.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    for (let j = 0; j <= 10; j++) {
      const yy = py - d * 0.4 + (j / 10) * (s * 0.78 + d * 0.4);
      const xx = px + s * (0.2 + k * 0.2) + Math.sin(now / 300 + j * 0.9 + k) * s * 0.03;
      if (j === 0) ctx.moveTo(xx, yy);
      else ctx.lineTo(xx, yy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawGelFill(ctx, px, py, s, rgb, now, k) {
  const g = ctx.createLinearGradient(0, py, 0, py + s);
  g.addColorStop(0, `rgba(${rgb},0.85)`);
  g.addColorStop(1, `rgba(${rgb},0.45)`);
  ctx.fillStyle = g;
  roundRect(ctx, px + s * 0.06, py + s * 0.06, s * 0.88, s * 0.88, s * 0.14);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(px + s * 0.14, py + s * 0.12, s * 0.5, Math.max(1, s * 0.05));
  // sleepy face
  ctx.strokeStyle = "rgba(20,20,40,0.55)";
  ctx.lineWidth = Math.max(1, s * 0.035);
  for (const sg of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(px + s / 2 + sg * s * 0.13, py + s * 0.5, s * 0.05, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
  badge(ctx, px + s * 0.8, py + s * 0.2, s, k);
}

function badge(ctx, x, y, s, k) {
  const r = Math.max(6, s * 0.13);
  ctx.fillStyle = ECHO[k % ECHO.length].main;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(5,10,25,0.8)";
  ctx.lineWidth = Math.max(1, r * 0.22);
  ctx.stroke();
  ctx.fillStyle = "#08101f";
  ctx.font = `800 ${Math.round(r * 1.25)}px ui-rounded, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(k + 1), x, y + r * 0.06);
}

// ---------- full board ----------
export function drawBoard(ctx, G, now) {
  const { L, W, view } = G;
  const { s, ox, oy } = view;
  const T0 = now / 1000;
  const disp = G.disp;
  const shake = G.shake && now < G.shake.until ? (Math.random() - 0.5) * G.shake.mag * ((G.shake.until - now) / 200) : 0;
  ctx.save();
  ctx.translate(shake, 0);
  if (G.base) ctx.drawImage(G.base, 0, 0, view.cw, view.ch);

  // smooth display values toward the current world
  const dt = Math.min(0.05, (now - (G.lastFrame || now)) / 1000);
  G.lastFrame = now;
  const k = 1 - Math.exp(-dt * 14);
  for (let i = 0; i < L.n; i++) {
    const t = L.tile[i];
    if (t === T.DOOR || t === T.BRIDGE) disp.open[i] += ((isOpenAt(L, W, i) ? 1 : 0) - disp.open[i]) * k;
    else if (t === T.PLATE) {
      let pr = 0;
      for (let a = 0; a < W.pos.length; a++) if (W.st[a] === ALIVE && W.pos[a] === i) pr = 1;
      if (W.crates.includes(i)) pr = 1;
      disp.open[i] += (pr - disp.open[i]) * k;
    } else if (t === T.LEVER) disp.open[i] += (((W.lev >> L.ch[i]) & 1) - disp.open[i]) * k;
  }

  // floor-level dynamics
  for (let y = 0; y < L.h; y++) {
    for (let x = 0; x < L.w; x++) {
      const i = y * L.w + x;
      const t = L.tile[i];
      const px = ox + x * s, py = oy + y * s;
      if (t === T.PLATE) drawPlate(ctx, px, py, s, L.ch[i], disp.open[i]);
      else if (t === T.FLOW) {
        const dd = DIRS[L.ch[i]];
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, py, s, s);
        ctx.clip();
        ctx.strokeStyle = "rgba(140,255,240,0.55)";
        ctx.lineWidth = Math.max(1.5, s * 0.07);
        ctx.lineCap = "round";
        const ph = (T0 * 1.6) % 1;
        for (let m = -1; m < 2; m++) {
          const o = (m + ph) * 0.5;
          const cx = px + s / 2 + dd[0] * o * s, cy = py + s / 2 + dd[1] * o * s;
          const bx = -dd[0] * s * 0.12, by = -dd[1] * s * 0.12;
          const pxn = -dd[1] * s * 0.13, pyn = dd[0] * s * 0.13;
          ctx.beginPath();
          ctx.moveTo(cx + bx + pxn, cy + by + pyn);
          ctx.lineTo(cx, cy);
          ctx.lineTo(cx + bx - pxn, cy + by - pyn);
          ctx.stroke();
        }
        ctx.restore();
      } else if (t === T.EXIT) {
        const ready = W.goo === L.allGoo;
        const cx = px + s / 2, cy = py + s / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.36, 0, Math.PI * 2);
        ctx.clip();
        ctx.strokeStyle = ready ? "rgba(120,255,230,0.75)" : "rgba(80,140,160,0.35)";
        ctx.lineWidth = Math.max(1, s * 0.035);
        for (let m = 0; m < 3; m++) {
          ctx.beginPath();
          ctx.arc(cx, cy, s * (0.1 + m * 0.09), T0 * (ready ? 3 : 0.8) + m * 2, T0 * (ready ? 3 : 0.8) + m * 2 + Math.PI * 1.2);
          ctx.stroke();
        }
        ctx.restore();
        ctx.lineWidth = Math.max(1.5, s * 0.06);
        ctx.strokeStyle = ready ? `rgba(120,255,230,${0.7 + 0.3 * Math.sin(T0 * 5)})` : "#3d5e6a";
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.4, 0, Math.PI * 2);
        ctx.stroke();
        if (ready) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          glow(ctx, cx, cy, s * 0.95, `rgba(80,255,210,${0.22 + 0.1 * Math.sin(T0 * 5)})`);
          ctx.restore();
        } else {
          // count of goo still missing
          const left = L.goo.length - popcount(W.goo);
          ctx.fillStyle = "rgba(182,255,92,0.75)";
          ctx.font = `800 ${Math.round(s * 0.28)}px ui-rounded, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(left), cx, cy + 1);
        }
      } else if (t === T.VENT) {
        const act = ventActive(L, i, W.t);
        const next = ventActive(L, i, W.t + 1);
        const cx = px + s / 2, cy = py + s / 2;
        if (!act && next) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          glow(ctx, cx, cy, s * 0.6, `rgba(255,140,40,${0.35 + 0.2 * Math.sin(T0 * 14)})`);
          ctx.restore();
          ctx.strokeStyle = PAL.warn;
          ctx.lineWidth = Math.max(1.5, s * 0.05);
          ctx.beginPath();
          ctx.arc(cx, cy, s * 0.38, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (act) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          glow(ctx, cx, cy, s * 0.7, "rgba(255,170,120,0.35)");
          ctx.restore();
        }
      } else if (t === T.PIT || t === T.GEL || t === T.BRIDGE) {
        const filled = W.filled.includes(i);
        if (t === T.BRIDGE && !filled) drawBridge(ctx, L, i, px, py, s, L.ch[i], disp.open[i]);
        if (t === T.GEL && !filled) {
          // bubbling gel
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          for (let m = 0; m < 3; m++) {
            const ph = (T0 * 0.7 + hash(i + m)) % 1;
            ctx.fillStyle = `rgba(200,90,255,${0.35 * (1 - ph)})`;
            ctx.beginPath();
            ctx.arc(px + s * (0.25 + 0.25 * m), py + s * (0.75 - ph * 0.4), s * 0.06 * (0.5 + ph), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        if (filled) {
          const who = W.pos.findIndex((p, a) => p === i && W.st[a] === SUNK);
          if (who >= 0) drawGelFill(ctx, px, py, s, ECHO[who % ECHO.length].rgb, now, who);
          else drawCrate(ctx, px + s / 2, py + s / 2, s, true);
        }
      }
    }
  }

  // echo trails (past this loop) and forecasts (if you stand still)
  if (G.trails) {
    for (let e = 0; e < G.trails.length; e++) {
      const tr = G.trails[e];
      const col = ECHO[e % ECHO.length].rgb;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (tr.past.length > 1) {
        ctx.strokeStyle = `rgba(${col},0.22)`;
        ctx.lineWidth = Math.max(2, s * 0.12);
        polyline(ctx, L, tr.past, s, ox, oy, e);
      }
      if (tr.future.length > 1) {
        ctx.strokeStyle = `rgba(${col},0.55)`;
        ctx.lineWidth = Math.max(1.2, s * 0.045);
        ctx.setLineDash([s * 0.06, s * 0.12]);
        ctx.lineDashOffset = -T0 * s * 0.5;
        polyline(ctx, L, tr.future, s, ox, oy, e);
        ctx.setLineDash([]);
        const last = tr.future[tr.future.length - 1];
        ctx.strokeStyle = `rgba(${col},0.5)`;
        ctx.lineWidth = Math.max(1, s * 0.04);
        ctx.beginPath();
        ctx.arc(ox + (last % L.w + 0.5) * s, oy + (Math.floor(last / L.w) + 0.5) * s, s * 0.22, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // goo drops (floor level, but glowy)
  for (let g = 0; g < L.goo.length; g++) {
    if ((W.goo >> g) & 1) continue;
    const i = L.goo[g];
    const px = ox + (i % L.w) * s, py = oy + Math.floor(i / L.w) * s;
    drawGooDrop(ctx, px + s / 2, py + s * 0.52 + Math.sin(T0 * 2.4 + g) * s * 0.04, s * 0.15, T0);
  }

  // standing things, row by row
  const p = animP(G, now);
  const actors = [];
  for (let a = 0; a < W.pos.length; a++) {
    if (W.st[a] === SUNK) continue;
    const dsp = actorDisplay(G, a, now);
    actors.push({ a, ...dsp });
  }
  const crates = W.crates.map((c) => {
    let x = c % L.w, y = Math.floor(c / L.w);
    const mv = G.anim && p < 1 && G.anim.crateMoves.find((m) => m.to === c);
    if (mv) {
      const e = ease(p);
      x = lerp(mv.from % L.w, x, e);
      y = lerp(Math.floor(mv.from / L.w), y, e);
    }
    return { x, y };
  });
  // a crate dropping into a pit this tick
  if (G.anim && p < 1) {
    for (const m of G.anim.crateMoves) {
      if (m.type !== "cratefill") continue;
      const e = ease(p);
      crates.push({ x: lerp(m.from % L.w, m.to % L.w, e), y: lerp(Math.floor(m.from / L.w), Math.floor(m.to / L.w), e), scale: 1 - e * 0.3 });
    }
  }
  for (let y = 0; y < L.h; y++) {
    for (let x = 0; x < L.w; x++) {
      const i = y * L.w + x;
      const t = L.tile[i];
      const px = ox + x * s, py = oy + y * s;
      if (t === T.WALL) drawWall(ctx, L, x, y, s, ox, oy, now);
      else if (t === T.DOOR) drawDoor(ctx, px, py, s, L.ch[i], disp.open[i], !!L.inv[i], now);
      else if (t === T.LEVER) drawLever(ctx, px, py, s, L.ch[i], disp.open[i]);
    }
    for (const c of crates) if (Math.round(c.y) === y) drawCrate(ctx, ox + (c.x + 0.5) * s, oy + (c.y + 0.26) * s, s * (c.scale || 1), false);
    // echoes first so the live blob sits on top when sharing a tile
    for (const A of actors) {
      if (Math.round(A.y) !== y) continue;
      drawActor(ctx, G, A, s, ox, oy, now);
    }
    for (let x = 0; x < L.w; x++) {
      const i = y * L.w + x;
      if (L.tile[i] === T.MEMB) drawMembrane(ctx, ox + x * s, oy + y * s, s, now);
    }
  }

  // echo badges on top of everything, fanned out when echoes share a tile
  const stackAt = new Map();
  for (const A of actors) {
    if (A.a === W.pos.length - 1 || W.st[A.a] === DEAD) continue;
    const key = Math.round(A.x * 4) + "," + Math.round(A.y * 4);
    const n = stackAt.get(key) || 0;
    stackAt.set(key, n + 1);
    badge(ctx, ox + (A.x + 0.5) * s + s * 0.3 - n * s * 0.27, oy + (A.y + 0.7) * s - s * 0.62, s, A.a);
  }

  // particles
  drawParticles(ctx, G, now);
  ctx.restore();
}

function polyline(ctx, L, pts, s, ox, oy, e) {
  const off = (e - 1) * s * 0.05;
  ctx.beginPath();
  for (let j = 0; j < pts.length; j++) {
    const X = ox + (pts[j] % L.w + 0.5) * s + off, Y = oy + (Math.floor(pts[j] / L.w) + 0.62) * s + off;
    if (j === 0) ctx.moveTo(X, Y);
    else ctx.lineTo(X, Y);
  }
  ctx.stroke();
}

function popcount(v) {
  let c = 0;
  while (v) { c += v & 1; v >>= 1; }
  return c;
}

function drawActor(ctx, G, A, s, ox, oy, now) {
  const { W } = G;
  const live = A.a === W.pos.length - 1;
  const cx = ox + (A.x + 0.5) * s, base = oy + (A.y + 0.7) * s;
  const dead = W.st[A.a] === DEAD;
  const d = DIRS[A.dir] || [0, 1];
  const look = [d[0], d[1] * 0.8 + 0.1];
  const spawnP = G.spawnAt ? clamp01((now - G.spawnAt - (live ? 120 : A.a * 60)) / 380) : 1;
  const sc = ease(spawnP);
  if (sc <= 0.01) return;
  const blink = (now + A.a * 977) % 3600 < 110;
  const t = now / 1000 + A.a * 1.3;
  const deadFade = dead ? Math.max(0, 1 - (now - (G.deadAt?.[A.a] || now)) / 500) : 1;
  if (deadFade <= 0) return;
  ctx.save();
  ctx.translate(cx, base);
  ctx.scale(sc, sc);
  if (live) {
    drawBlob(ctx, 0, 0, s, { sq: A.sq, look, mode: "live", t, alpha: deadFade, blink });
  } else {
    const col = ECHO[A.a % ECHO.length];
    drawBlob(ctx, 0, 0, s, { sq: A.sq, look, mode: "echo", rgb: col.rgb, t, alpha: 0.95 * deadFade, blink });
  }
  ctx.restore();
}

// ---------- particles ----------
export function spawn(G, kind, x, y, opts = {}) {
  const P = G.fx;
  const n = opts.n || 10;
  for (let k = 0; k < n; k++) {
    const ang = Math.random() * Math.PI * 2;
    const sp = (opts.speed || 1) * (0.4 + Math.random());
    P.push({
      kind, x, y,
      vx: Math.cos(ang) * sp * (opts.spread ?? 1),
      vy: Math.sin(ang) * sp * (opts.spread ?? 1) - (opts.up || 0),
      life: 0, max: (opts.life || 0.6) * (0.7 + Math.random() * 0.6),
      color: opts.color || "182,255,92", size: (opts.size || 0.06) * (0.6 + Math.random() * 0.8),
    });
  }
  if (P.length > 600) P.splice(0, P.length - 600);
}

function drawParticles(ctx, G, now) {
  const { s, ox, oy } = G.view;
  const dt = Math.min(0.05, (now - (G.lastFx || now)) / 1000);
  G.lastFx = now;
  const P = G.fx;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let k = P.length - 1; k >= 0; k--) {
    const q = P[k];
    q.life += dt;
    if (q.life >= q.max) { P.splice(k, 1); continue; }
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    const f = q.life / q.max;
    const X = ox + q.x * s, Y = oy + q.y * s;
    if (q.kind === "ring") {
      ctx.strokeStyle = `rgba(${q.color},${0.7 * (1 - f)})`;
      ctx.lineWidth = Math.max(1, s * 0.05 * (1 - f));
      ctx.beginPath();
      ctx.arc(X, Y, s * (0.2 + f * q.size * 10), 0, Math.PI * 2);
      ctx.stroke();
    } else if (q.kind === "steam") {
      q.vy -= dt * 0.6;
      ctx.fillStyle = `rgba(${q.color},${0.22 * (1 - f)})`;
      ctx.beginPath();
      ctx.arc(X, Y, s * q.size * (1 + f * 3), 0, Math.PI * 2);
      ctx.fill();
    } else {
      q.vy += dt * (q.kind === "dust" ? 0 : 1.5);
      q.vx *= 0.96;
      ctx.fillStyle = `rgba(${q.color},${1 - f})`;
      ctx.beginPath();
      ctx.arc(X, Y, Math.max(0.8, s * q.size * (1 - f * 0.5)), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Ongoing steam from active vents (called every frame)
export function ambientFx(G, now) {
  const { L, W } = G;
  if (!G.nextSteam || now > G.nextSteam) {
    G.nextSteam = now + 70;
    for (let i = 0; i < L.n; i++) {
      if (L.tile[i] !== T.VENT || !ventActive(L, i, W.t)) continue;
      const x = (i % L.w) + 0.5 + (Math.random() - 0.5) * 0.4, y = Math.floor(i / L.w) + 0.5;
      spawn(G, "steam", x, y, { n: 2, speed: 0.25, up: 1.2, life: 1.1, size: 0.12, color: "235,240,255" });
    }
  }
}

// ---------- timeline ----------
export function drawTimeline(ctx, G, rect, now) {
  const { L } = G;
  const { x, y, w, h } = rect;
  const lanes = G.timeline || [];
  const n = L.maxTicks;
  ctx.save();
  ctx.fillStyle = "rgba(8,14,30,0.82)";
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(110,160,220,0.18)";
  ctx.lineWidth = 1;
  ctx.stroke();
  const labelW = 34;
  const gx = x + labelW, gw = w - labelW - 10;
  const cw = gw / n;
  const hasVents = L.tile.includes(T.VENT);
  const rows = lanes.length + (hasVents ? 1 : 0);
  const rh = Math.min(16, (h - 14) / Math.max(1, rows));
  const top = y + (h - rows * rh) / 2;
  const t = G.W.t;
  // tick columns
  for (let k = 0; k < n; k++) {
    ctx.fillStyle = k < t ? "rgba(120,200,255,0.06)" : k % 2 ? "rgba(255,255,255,0.025)" : "rgba(255,255,255,0.045)";
    ctx.fillRect(gx + k * cw + 0.5, top - 3, cw - 1, rows * rh + 6);
  }
  ctx.font = `700 ${Math.round(Math.min(11, rh * 0.75))}px ui-rounded, system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  let r = 0;
  if (hasVents) {
    const vi = L.tile.indexOf(T.VENT);
    const yy = top + rh / 2;
    ctx.fillStyle = "rgba(255,170,110,0.8)";
    ctx.fillText("♨", gx - 8, yy);
    for (let k = 0; k <= n; k++) {
      const a0 = ventActive(L, vi, k);
      const vi2 = L.ch.findIndex((c, i) => L.tile[i] === T.VENT && c === 1);
      const a1 = vi2 >= 0 && ventActive(L, vi2, k);
      if (k === n) break;
      if (a0) { ctx.fillStyle = "rgba(255,150,90,0.55)"; ctx.fillRect(gx + k * cw + 1, yy - rh * 0.32, cw - 2, rh * 0.26); }
      if (a1) { ctx.fillStyle = "rgba(255,210,120,0.5)"; ctx.fillRect(gx + k * cw + 1, yy + rh * 0.06, cw - 2, rh * 0.26); }
    }
    r++;
  }
  for (let l = 0; l < lanes.length; l++, r++) {
    const lane = lanes[l];
    const yy = top + r * rh + rh / 2;
    const col = lane.live ? "157,255,181" : ECHO[l % ECHO.length].rgb;
    ctx.fillStyle = `rgba(${col},0.95)`;
    ctx.fillText(lane.live ? "you" : `#${l + 1}`, gx - 8, yy);
    for (let k = 0; k < lane.marks.length && k < n; k++) {
      const m = lane.marks[k];
      if (!m) continue;
      const cx = gx + k * cw + cw / 2;
      const future = k >= t;
      const al = future ? 0.4 : 0.95;
      if (m === "end") {
        ctx.fillStyle = `rgba(${col},${al * 0.6})`;
        ctx.fillRect(cx - cw / 2, yy - 0.5, cw * (n - k), 1);
        break;
      }
      if (m === "move") {
        ctx.fillStyle = `rgba(${col},${al})`;
        ctx.beginPath();
        ctx.arc(cx, yy, Math.max(1.5, Math.min(cw, rh) * 0.18), 0, Math.PI * 2);
        ctx.fill();
      } else if (m === "wait") {
        ctx.fillStyle = `rgba(${col},${al * 0.45})`;
        ctx.fillRect(cx - cw * 0.25, yy - 0.75, cw * 0.5, 1.5);
      } else if (m === "bump") {
        ctx.strokeStyle = `rgba(255,120,120,${al})`;
        ctx.lineWidth = 1.5;
        const q = Math.min(cw, rh) * 0.2;
        ctx.beginPath();
        ctx.moveTo(cx - q, yy - q); ctx.lineTo(cx + q, yy + q);
        ctx.moveTo(cx + q, yy - q); ctx.lineTo(cx - q, yy + q);
        ctx.stroke();
      } else if (m === "slurp") {
        drawGooDrop(ctx, cx, yy + 1, Math.min(cw, rh) * 0.2, 0, future ? 0.5 : 1);
      } else if (m.startsWith("ch")) {
        const c = CH[+m[2]];
        ctx.fillStyle = c.main;
        ctx.globalAlpha = al;
        ctx.fillRect(cx - Math.min(cw, rh) * 0.22, yy - Math.min(cw, rh) * 0.22, Math.min(cw, rh) * 0.44, Math.min(cw, rh) * 0.44);
        ctx.globalAlpha = 1;
      } else if (m === "dead") {
        ctx.fillStyle = `rgba(255,140,90,${al})`;
        ctx.fillText("✕", cx + 4, yy);
      } else if (m === "sink") {
        ctx.fillStyle = `rgba(200,120,255,${al})`;
        ctx.fillRect(cx - cw * 0.3, yy - 2, cw * 0.6, 4);
      }
    }
  }
  // cursor
  const cxr = gx + Math.min(t, n) * cw;
  ctx.fillStyle = "rgba(157,255,181,0.9)";
  ctx.fillRect(cxr - 1, top - 6, 2, rows * rh + 12);
  ctx.beginPath();
  ctx.moveTo(cxr - 5, top - 8);
  ctx.lineTo(cxr + 5, top - 8);
  ctx.lineTo(cxr, top - 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
