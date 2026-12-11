// Canvas renderer for the Taste Lab: kitchen backdrop, tiles, the jelly
// blob, particles, HUD. Everything is drawn in code.
import { T, PW, PH, tile, powers, FLAVOURS, COMBOS } from "./engine.js";
import { TAU, rr, glow, withA, mix, drawFlavour, drawGoo, star, drawBlobIcon } from "./art.js";

const BLOB = "#8fdc4e";
const PAR = 0.45; // background parallax factor

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createRenderer(canvas) {
  return {
    canvas,
    ctx: canvas.getContext("2d"),
    W: 1, H: 1, dpr: 1, scale: 1, k: 1,
    cam: { x: 0, y: 0, shake: 0, focus: null },
    parts: [],
    anims: [],
    blob: { sx: 1, sy: 1, vsx: 0, vsy: 0, blink: 2, look: 0, lookY: 0, gulp: 0, happy: 0, trail: [], face: 1 },
    bg: null, bgKey: "",
    tiles: null, tilesKey: "",
    toast: null,
    slotPulse: [0, 0, 0],
    gooPulse: 0,
    titleT: 0,
    menuBg: null, menuKey: "",
    touch: false,
    keyNames: {},
  };
}

export function resize(R, w, h, dpr) {
  R.W = Math.max(1, w);
  R.H = Math.max(1, h);
  R.dpr = dpr;
  R.canvas.width = Math.round(R.W * dpr);
  R.canvas.height = Math.round(R.H * dpr);
  R.bgKey = R.tilesKey = R.menuKey = "";
}

function computeScale(R, g) {
  const rw = g.w * T, rh = g.h * T;
  const small = Math.min(R.W, R.H) < 520;
  const minS = (small ? 27 : 30) / T;
  const maxS = 2.3;
  return clamp(Math.min(R.W / rw, R.H / rh), minS, maxS);
}

export function enterRoom(R, g) {
  R.parts.length = 0;
  R.anims.length = 0;
  R.blob.trail.length = 0;
  R.cam.focus = null;
  R.cam.shake = 0;
  R.toast = null;
  R.roomIntro = 2.6;
  R.scale = computeScale(R, g);
  const c = cameraTarget(R, g);
  R.cam.x = c.x;
  R.cam.y = c.y;
}

function cameraTarget(R, g) {
  const p = g.p;
  const s = R.scale;
  const vw = R.W / s, vh = R.H / s;
  const rw = g.w * T, rh = g.h * T;
  let tx = p.x + p.face * 36 + p.vx * 0.12;
  let ty = p.y - 10 + (R.touch && R.H > R.W ? 30 : 0);
  if (R.cam.focus) { tx = R.cam.focus.x; ty = R.cam.focus.y; }
  const cx = rw <= vw ? rw / 2 : clamp(tx, vw / 2, rw - vw / 2);
  // keep a little room for the touch controls at the bottom
  const padB = R.touch ? 120 / s : 0;
  let cy;
  if (rh + padB <= vh) cy = rh / 2 + padB / 2;
  else cy = clamp(ty + padB * 0.5, vh / 2, rh - vh / 2 + padB);
  return { x: cx, y: cy };
}

// ------------------------------------------------------------------ backdrop
function paintBackdrop(c, bw, bh, seed, opts = {}) {
  const r = rng(seed * 7919 + 13);
  const grd = c.createLinearGradient(0, 0, 0, bh);
  grd.addColorStop(0, "#f8ead3");
  grd.addColorStop(0.6, "#f2dcbb");
  grd.addColorStop(1, "#e7c79f");
  c.fillStyle = grd;
  c.fillRect(0, 0, bw, bh);
  // subway tiles
  const tw = 44, th = 22;
  for (let y = 0, row = 0; y < bh; y += th, row++) {
    for (let x = -(row % 2) * tw * 0.5; x < bw; x += tw) {
      const v = r();
      c.fillStyle = v < 0.12 ? "rgba(255,255,255,0.32)" : v > 0.92 ? "rgba(190,140,90,0.08)" : "rgba(255,250,240,0.18)";
      rr(c, x + 1, y + 1, tw - 2, th - 2, 3);
      c.fill();
      c.fillStyle = "rgba(255,255,255,0.25)";
      c.fillRect(x + 3, y + 2, tw - 8, 1.5);
    }
  }
  c.strokeStyle = "rgba(170,125,80,0.13)";
  c.lineWidth = 1;
  for (let y = 0, row = 0; y < bh; y += th, row++) {
    c.beginPath();
    c.moveTo(0, y + 0.5);
    c.lineTo(bw, y + 0.5);
    c.stroke();
  }
  // windows with warm daylight
  const nWin = Math.max(1, Math.round(bw / 900));
  for (let i = 0; i < nWin; i++) {
    const wx = (bw / nWin) * (i + 0.5) - 90 + (r() - 0.5) * 120;
    const wy = 60 + r() * 40;
    drawWindow(c, wx, wy, 180, 150, r);
  }
  // shelves with jars and bottles
  for (let y = 210 + r() * 40; y < bh - 60; y += 230 + r() * 60) {
    let x = 20 + r() * 120;
    while (x < bw - 200) {
      const len = 220 + r() * 300;
      drawShelfRow(c, x, y, len, r);
      x += len + 120 + r() * 260;
    }
  }
  // utensil rails and hanging pots
  for (let x = 120 + r() * 200; x < bw - 200; x += 700 + r() * 400) {
    const y = 40 + r() * 30;
    drawUtensilRail(c, x, y, r);
  }
  // a clock
  if (!opts.noClock) {
    const cx = bw * (0.3 + r() * 0.4), cy = 70;
    drawClock(c, cx, cy, 26);
  }
  // soft light spill from the windows and a warm haze to push it back
  const lg = c.createRadialGradient(bw * 0.5, -100, 50, bw * 0.5, -100, Math.max(bw, bh) * 0.9);
  lg.addColorStop(0, "rgba(255,240,200,0.35)");
  lg.addColorStop(1, "rgba(255,240,200,0)");
  c.fillStyle = lg;
  c.fillRect(0, 0, bw, bh);
  c.fillStyle = "rgba(246,226,198,0.42)";
  c.fillRect(0, 0, bw, bh);
}

function drawWindow(c, x, y, w, h, r) {
  c.save();
  c.fillStyle = "rgba(120,80,50,0.15)";
  rr(c, x - 6, y - 6 + 6, w + 12, h + 12, 10);
  c.fill();
  c.fillStyle = "#c99a6b";
  rr(c, x - 8, y - 8, w + 16, h + 16, 10);
  c.fill();
  const sky = c.createLinearGradient(0, y, 0, y + h);
  sky.addColorStop(0, "#a9d8f0");
  sky.addColorStop(0.7, "#ffe3c2");
  sky.addColorStop(1, "#ffd0a0");
  c.fillStyle = sky;
  rr(c, x, y, w, h, 6);
  c.fill();
  // clouds and a distant hill
  c.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < 3; i++) {
    const cx = x + 20 + r() * (w - 40), cy = y + 20 + r() * 40;
    for (let j = 0; j < 4; j++) {
      c.beginPath();
      c.arc(cx + j * 9 - 14, cy + (j % 2) * -4, 9 + (j % 2) * 3, 0, TAU);
      c.fill();
    }
  }
  c.fillStyle = "#9cc58a";
  c.beginPath();
  c.moveTo(x, y + h);
  c.quadraticCurveTo(x + w * 0.3, y + h - 45, x + w * 0.6, y + h - 20);
  c.quadraticCurveTo(x + w * 0.85, y + h - 40, x + w, y + h - 18);
  c.lineTo(x + w, y + h);
  c.fill();
  c.fillStyle = "#c99a6b";
  c.fillRect(x + w / 2 - 3, y, 6, h);
  c.fillRect(x, y + h / 2 - 3, w, 6);
  // gingham curtains
  for (const side of [0, 1]) {
    const cx = side ? x + w - 34 : x - 14;
    c.fillStyle = "#e86a5c";
    c.beginPath();
    c.moveTo(cx, y - 10);
    c.lineTo(cx + 48, y - 10);
    c.quadraticCurveTo(cx + (side ? 30 : 18), y + h * 0.5, cx + (side ? 44 : 4), y + h + 6);
    c.lineTo(cx + (side ? 48 : 0), y + h + 6);
    c.lineTo(cx + (side ? 48 : 0), y - 10);
    c.closePath();
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = "rgba(255,255,255,0.35)";
    for (let gx = cx; gx < cx + 48; gx += 10) c.fillRect(gx, y - 10, 5, h + 20);
    for (let gy = y - 10; gy < y + h + 10; gy += 10) c.fillRect(cx, gy, 48, 5);
    c.restore();
  }
  c.fillStyle = "#e86a5c";
  rr(c, x - 22, y - 16, w + 44, 12, 5);
  c.fill();
  // sill + herb pot
  c.fillStyle = "#b98657";
  rr(c, x - 14, y + h + 6, w + 28, 9, 3);
  c.fill();
  const px = x + w * 0.7;
  c.fillStyle = "#d0703f";
  c.beginPath();
  c.moveTo(px - 12, y + h - 12);
  c.lineTo(px + 12, y + h - 12);
  c.lineTo(px + 9, y + h + 6);
  c.lineTo(px - 9, y + h + 6);
  c.fill();
  c.fillStyle = "#5c9e48";
  for (let i = 0; i < 7; i++) {
    c.beginPath();
    c.ellipse(px - 10 + i * 3.5, y + h - 20 - (i % 3) * 5, 4, 8, (i - 3) * 0.25, 0, TAU);
    c.fill();
  }
  c.restore();
}

const JAR_FILL = ["#e0475b", "#f2b134", "#7cb85a", "#f6efe0", "#8a5a3c", "#e98a3a", "#c9557f"];
function drawShelfRow(c, x, y, len, r) {
  // items
  let ix = x + 10;
  while (ix < x + len - 30) {
    const kind = r();
    if (kind < 0.45) {
      const w = 22 + r() * 14, h = 26 + r() * 22;
      const col = JAR_FILL[(r() * JAR_FILL.length) | 0];
      c.fillStyle = "rgba(255,255,255,0.45)";
      rr(c, ix, y - h, w, h, 6);
      c.fill();
      c.fillStyle = withA(col, 0.85);
      rr(c, ix + 2, y - h * 0.72, w - 4, h * 0.72 - 2, 5);
      c.fill();
      c.fillStyle = "#b8865a";
      rr(c, ix - 1, y - h - 6, w + 2, 7, 2);
      c.fill();
      c.fillStyle = "rgba(255,250,235,0.9)";
      rr(c, ix + 4, y - h * 0.55, w - 8, h * 0.25, 2);
      c.fill();
      c.fillStyle = "rgba(255,255,255,0.6)";
      c.fillRect(ix + 3, y - h + 3, 3, h - 8);
      ix += w + 6 + r() * 8;
    } else if (kind < 0.7) {
      const h = 34 + r() * 22, w = 12 + r() * 6;
      const col = ["#3f8f6b", "#a8432e", "#2f6f9c", "#d6a23a"][(r() * 4) | 0];
      c.fillStyle = withA(col, 0.9);
      rr(c, ix, y - h * 0.7, w, h * 0.7, 4);
      c.fill();
      c.fillRect(ix + w * 0.3, y - h, w * 0.4, h * 0.32);
      c.fillStyle = "#d9c3a0";
      c.fillRect(ix + 1, y - h * 0.5, w - 2, h * 0.2);
      ix += w + 6 + r() * 8;
    } else if (kind < 0.85) {
      // stack of cookbooks
      let by = y;
      for (let i = 0; i < 3; i++) {
        const bw = 34 + r() * 12;
        c.fillStyle = ["#c25b4a", "#4f7fa6", "#e0b04f", "#6a9a5a"][(r() * 4) | 0];
        rr(c, ix + (r() - 0.5) * 4, by - 8, bw, 8, 2);
        c.fill();
        by -= 8;
      }
      ix += 50;
    } else {
      // plates on edge
      for (let i = 0; i < 3; i++) {
        c.fillStyle = i % 2 ? "#f6f1e7" : "#e8e1d2";
        c.beginPath();
        c.ellipse(ix + 14 + i * 4, y - 15, 5, 15, 0, 0, TAU);
        c.fill();
        c.strokeStyle = "rgba(80,110,160,0.4)";
        c.stroke();
      }
      ix += 36;
    }
  }
  // plank
  c.fillStyle = "rgba(110,70,40,0.18)";
  c.fillRect(x + 2, y + 8, len, 8);
  c.fillStyle = "#c08a58";
  rr(c, x, y, len, 9, 3);
  c.fill();
  c.fillStyle = "#e2b07c";
  c.fillRect(x + 2, y + 1, len - 4, 2);
  c.fillStyle = "#9c6a40";
  for (const bx of [x + 16, x + len - 26]) {
    c.beginPath();
    c.moveTo(bx, y + 9);
    c.lineTo(bx + 10, y + 9);
    c.lineTo(bx + 3, y + 24);
    c.closePath();
    c.fill();
  }
}

function drawUtensilRail(c, x, y, r) {
  c.strokeStyle = "#9a8f86";
  c.lineWidth = 4;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + 240, y);
  c.stroke();
  const tools = ["ladle", "spatula", "whisk", "pan", "spoon"];
  for (let i = 0; i < 4; i++) {
    const tx = x + 30 + i * 58;
    const t = tools[(r() * tools.length) | 0];
    c.strokeStyle = "#7e746c";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(tx, y + 6, 5, Math.PI, 0);
    c.stroke();
    c.lineWidth = 4;
    c.strokeStyle = t === "pan" ? "#3b3330" : "#b0a69c";
    c.beginPath();
    c.moveTo(tx, y + 10);
    c.lineTo(tx, y + (t === "pan" ? 30 : 60));
    c.stroke();
    if (t === "ladle" || t === "spoon") {
      c.fillStyle = "#b9aea4";
      c.beginPath();
      c.ellipse(tx, y + 66, t === "ladle" ? 11 : 7, t === "ladle" ? 9 : 10, 0, 0, TAU);
      c.fill();
    } else if (t === "spatula") {
      c.fillStyle = "#e07a4b";
      rr(c, tx - 9, y + 56, 18, 24, 4);
      c.fill();
    } else if (t === "whisk") {
      c.strokeStyle = "#c4bab0";
      c.lineWidth = 1.5;
      for (let k = -2; k <= 2; k++) {
        c.beginPath();
        c.ellipse(tx, y + 72, 3 + Math.abs(k) * 3, 16, 0, 0, TAU);
        c.stroke();
      }
    } else if (t === "pan") {
      c.fillStyle = "#c8703c";
      c.beginPath();
      c.arc(tx, y + 54, 24, 0, TAU);
      c.fill();
      c.fillStyle = "#e4945e";
      c.beginPath();
      c.arc(tx - 5, y + 50, 16, 0, TAU);
      c.fill();
    }
  }
}

function drawClock(c, x, y, r) {
  c.fillStyle = "#e86a5c";
  c.beginPath();
  c.arc(x, y, r + 4, 0, TAU);
  c.fill();
  c.fillStyle = "#fffaf0";
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
  c.strokeStyle = "#5a4a40";
  c.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    c.beginPath();
    c.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
    c.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
    c.stroke();
  }
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + r * 0.45, y - r * 0.2);
  c.moveTo(x, y);
  c.lineTo(x - r * 0.1, y - r * 0.65);
  c.stroke();
}

function ensureBackdrop(R, g) {
  const s = R.scale;
  const bw = Math.ceil(g.w * T * PAR + R.W / s + 240);
  const bh = Math.ceil(g.h * T * PAR + R.H / s + 240);
  const key = `${g.index}:${bw}:${bh}:${s}:${R.dpr}`;
  if (R.bgKey === key) return;
  let k = s * R.dpr;
  k = Math.min(k, 4096 / bw, 4096 / bh);
  const cv = document.createElement("canvas");
  cv.width = Math.ceil(bw * k);
  cv.height = Math.ceil(bh * k);
  const c = cv.getContext("2d");
  c.scale(k, k);
  paintBackdrop(c, bw, bh, g.index + 1);
  R.bg = { cv, bw, bh };
  R.bgKey = key;
}

// ------------------------------------------------------------------ tiles
const isWall = (ch) => ch === "#" || ch === "1" || ch === "2";

function paintTiles(c, g) {
  const W = g.w, H = g.h;
  const wall = (cc, r) => (cc < 0 || cc >= W || r < 0 || r >= H ? true : isWall(tile(g, cc, r)));
  for (let r = 0; r < H; r++)
    for (let cc = 0; cc < W; cc++) {
      const ch = tile(g, cc, r);
      const x = cc * T, y = r * T;
      if (isWall(ch)) {
        const up = wall(cc, r - 1), dn = wall(cc, r + 1), lf = wall(cc - 1, r), rt = wall(cc + 1, r);
        const interior = up && dn && lf && rt;
        // body
        c.fillStyle = interior ? "#2f5a5d" : "#386a6e";
        c.fillRect(x, y, T, T);
        if (interior) {
          c.fillStyle = (cc + r) % 2 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.04)";
          c.fillRect(x + 1, y + 1, T - 2, T - 2);
          c.strokeStyle = "rgba(20,45,47,0.45)";
          c.lineWidth = 1;
          c.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
        } else {
          const gr = c.createLinearGradient(x, y, x + T, y + T);
          gr.addColorStop(0, "#5c9aa0");
          gr.addColorStop(1, "#3c7176");
          c.fillStyle = gr;
          rr(c, x + 2, y + 2, T - 4, T - 4, 4);
          c.fill();
          c.fillStyle = "rgba(255,255,255,0.18)";
          rr(c, x + 4, y + 4, T - 14, 3, 1.5);
          c.fill();
        }
        if (!up) {
          // butcher-block counter
          const wg = c.createLinearGradient(0, y, 0, y + 9);
          wg.addColorStop(0, "#e9b17a");
          wg.addColorStop(1, "#b9773f");
          c.fillStyle = wg;
          c.fillRect(x - (lf ? 0 : 1), y, T + (lf ? 0 : 1) + (rt ? 0 : 1), 9);
          c.fillStyle = "rgba(255,240,210,0.7)";
          c.fillRect(x, y + 1, T, 1.5);
          c.fillStyle = "rgba(120,70,30,0.35)";
          for (let i = 0; i < 2; i++) c.fillRect(x + ((cc * 13 + i * 17) % 26) + 2, y + 4 + i * 2, 6, 1);
          c.fillStyle = "rgba(0,0,0,0.22)";
          c.fillRect(x, y + 9, T, 2);
        }
        if (!dn) {
          c.fillStyle = "rgba(0,0,0,0.25)";
          c.fillRect(x, y + T - 4, T, 4);
        }
        c.strokeStyle = "#1c3638";
        c.lineWidth = 2;
        c.beginPath();
        if (!up) { c.moveTo(x, y + 1); c.lineTo(x + T, y + 1); }
        if (!dn) { c.moveTo(x, y + T - 1); c.lineTo(x + T, y + T - 1); }
        if (!lf) { c.moveTo(x + 1, y); c.lineTo(x + 1, y + T); }
        if (!rt) { c.moveTo(x + T - 1, y); c.lineTo(x + T - 1, y + T); }
        c.stroke();
      } else if (ch === "=") {
        const lf = tile(g, cc - 1, r) === "=", rt = tile(g, cc + 1, r) === "=";
        c.fillStyle = "rgba(60,30,10,0.18)";
        c.fillRect(x, y + 9, T, 5);
        const wg = c.createLinearGradient(0, y, 0, y + 9);
        wg.addColorStop(0, "#b8743f");
        wg.addColorStop(1, "#6f3f1c");
        c.fillStyle = wg;
        rr(c, x + (lf ? -1 : 1), y, T + (lf ? 1 : -1) + (rt ? 1 : -1), 9, lf && rt ? 0 : 3);
        c.fill();
        c.fillStyle = "rgba(255,240,210,0.6)";
        c.fillRect(x + 2, y + 1, T - 4, 1.5);
        c.strokeStyle = "#3e200b";
        c.lineWidth = 2;
        c.strokeRect(x + (lf ? 0 : 1), y + 1, T - (lf ? 0 : 1) - (rt ? 0 : 1), 8);
        // red gingham lip so shelves read as standable
        for (let i = 0; i < 4; i++) {
          c.fillStyle = i % 2 ? "#fff1e6" : "#e0483c";
          c.fillRect(x + i * 8, y + 9, 8, 3);
        }
        if (!lf || !rt || cc % 3 === 0) {
          c.fillStyle = "#6e4220";
          const bx = !lf ? x + 6 : !rt ? x + T - 12 : x + T / 2 - 3;
          c.beginPath();
          c.moveTo(bx, y + 9);
          c.lineTo(bx + 7, y + 9);
          c.lineTo(bx + 2, y + 20);
          c.closePath();
          c.fill();
        }
      } else if (ch === "^") {
        // upturned fork tines
        c.fillStyle = "#6b7380";
        rr(c, x + 3, y + T - 6, T - 6, 6, 2);
        c.fill();
        for (let i = 0; i < 4; i++) {
          const tx = x + 7 + i * 6;
          const gr = c.createLinearGradient(tx - 2, 0, tx + 2, 0);
          gr.addColorStop(0, "#f4f7fb");
          gr.addColorStop(1, "#8c96a6");
          c.fillStyle = gr;
          c.beginPath();
          c.moveTo(tx - 2, y + T - 5);
          c.lineTo(tx - 1.2, y + 12);
          c.lineTo(tx, y + 9);
          c.lineTo(tx + 1.2, y + 12);
          c.lineTo(tx + 2, y + T - 5);
          c.closePath();
          c.fill();
        }
      }
    }
  // round the outer corners of walls
  c.save();
  c.globalCompositeOperation = "destination-out";
  const rad = 7;
  for (let r = 0; r < H; r++)
    for (let cc = 0; cc < W; cc++) {
      if (!isWall(tile(g, cc, r))) continue;
      const up = wall(cc, r - 1), dn = wall(cc, r + 1), lf = wall(cc - 1, r), rt = wall(cc + 1, r);
      const x = cc * T, y = r * T;
      const corner = (cx, cy, sx, sy) => {
        c.beginPath();
        c.moveTo(cx, cy);
        c.lineTo(cx + sx * rad, cy);
        c.quadraticCurveTo(cx, cy, cx, cy + sy * rad);
        c.closePath();
        c.fill();
      };
      if (!up && !lf) corner(x, y, 1, 1);
      if (!up && !rt) corner(x + T, y, -1, 1);
      if (!dn && !lf) corner(x, y + T, 1, -1);
      if (!dn && !rt) corner(x + T, y + T, -1, -1);
    }
  c.restore();
}

function ensureTiles(R, g) {
  const key = `${g.index}:${R.scale}:${R.dpr}`;
  if (R.tilesKey === key) return;
  let k = R.scale * R.dpr;
  k = Math.min(k, 6000 / (g.w * T), 6000 / (g.h * T));
  const cv = document.createElement("canvas");
  cv.width = Math.ceil(g.w * T * k);
  cv.height = Math.ceil(g.h * T * k);
  const c = cv.getContext("2d");
  c.scale(k, k);
  paintTiles(c, g);
  R.tiles = cv;
  R.tilesKey = key;
}

// ------------------------------------------------------------------ dynamic tiles
function drawDynamicTiles(R, g, c0, r0, c1, r1, t) {
  const ctx = R.ctx;
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const ch = tile(g, c, r);
      const x = c * T, y = r * T;
      switch (ch) {
        case "I": drawIce(ctx, x, y, (g.melt.get(r * g.w + c) || 0) / 0.24, t, c, r); break;
        case "C": drawCrate(ctx, x, y, c, r); break;
        case "S": drawStove(ctx, x, y, t, c); break;
        case "<": case ">": drawConveyor(ctx, x, y, ch === ">" ? 1 : -1, t, tile(g, c - 1, r) === ch, tile(g, c + 1, r) === ch); break;
        case "A": case "B": drawDoor(ctx, x, y, ch, tile(g, c, r - 1) !== ch, tile(g, c, r + 1) !== ch, 0); break;
        case "1": case "2": drawPlate(ctx, x, y, ch, g.latched.has(ch), t); break;
        case "f": drawFrozen(ctx, x, y, g.t - (g.frozeAt.get(r * g.w + c) ?? -9), c, tile(g, c - 1, r) === "f", tile(g, c + 1, r) === "f"); break;
        default: break;
      }
    }
  // doors sliding open
  for (const d of g.doorAnims) {
    const k = clamp((g.t - d.t) / 0.55, 0, 1);
    if (k >= 1) continue;
    const e = k * k * (3 - 2 * k);
    const x = d.c * T, y = d.r * T;
    R.ctx.save();
    R.ctx.beginPath();
    R.ctx.rect(x - 2, y, T + 4, T);
    R.ctx.clip();
    drawDoor(R.ctx, x, y - e * T, d.ch, false, false, k);
    R.ctx.restore();
  }
}

function drawIce(ctx, x, y, melt, t, c, r) {
  const m = clamp(melt, 0, 1);
  const inset = 1 + m * 6;
  ctx.save();
  if (m > 0) ctx.translate(Math.sin(t * 60 + c) * m * 0.8, 0);
  const gr = ctx.createLinearGradient(x, y, x + T, y + T);
  gr.addColorStop(0, `rgba(236,250,255,${0.92 - m * 0.3})`);
  gr.addColorStop(1, `rgba(138,203,240,${0.88 - m * 0.3})`);
  ctx.fillStyle = gr;
  rr(ctx, x + inset, y + inset + m * 4, T - inset * 2, T - inset * 2 - m * 4, 6 + m * 4);
  ctx.fill();
  ctx.strokeStyle = "rgba(80,150,200,0.85)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  rr(ctx, x + inset + 3, y + inset + 3 + m * 4, 9, 4, 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + T - inset - 5, y + inset + 6);
  ctx.lineTo(x + T - inset - 5, y + T - inset - 8);
  ctx.stroke();
  if (m > 0.2) {
    ctx.strokeStyle = "rgba(60,120,170,0.7)";
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 10);
    ctx.lineTo(x + 15, y + 17);
    ctx.lineTo(x + 12, y + 24);
    ctx.moveTo(x + 15, y + 17);
    ctx.lineTo(x + 23, y + 15);
    ctx.stroke();
  }
  if (((c * 7 + r * 3) % 5) === 0) star(ctx, x + 22, y + 9, 2 + Math.sin(t * 3 + c) * 1.2, "rgba(255,255,255,0.95)");
  ctx.restore();
}

function drawFrozen(ctx, x, y, age, c, lf, rt) {
  const k = clamp(age / 0.18, 0, 1);
  ctx.save();
  const gr = ctx.createLinearGradient(0, y, 0, y + T);
  gr.addColorStop(0, "rgba(245,252,255,0.97)");
  gr.addColorStop(1, "rgba(160,215,245,0.9)");
  ctx.fillStyle = gr;
  const w = T * k;
  rr(ctx, x + (T - w) / 2 - (lf ? 1 : 0), y, w + (lf ? 1 : 0) + (rt ? 1 : 0), T, lf && rt ? 0 : 5);
  ctx.fill();
  ctx.strokeStyle = "rgba(90,160,210,0.8)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y + 1);
  ctx.lineTo(x + T, y + 1);
  ctx.stroke();
  ctx.strokeStyle = "rgba(120,180,220,0.55)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 4 + (c % 3) * 5, y + 6);
  ctx.lineTo(x + 14, y + 14);
  ctx.lineTo(x + 10, y + 26);
  ctx.moveTo(x + 14, y + 14);
  ctx.lineTo(x + 26, y + 18);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillRect(x + 3, y + 3, T - 6, 2);
  ctx.restore();
}

function drawCrate(ctx, x, y, c, r) {
  ctx.save();
  ctx.fillStyle = "#b98149";
  rr(ctx, x + 1, y + 1, T - 2, T - 2, 3);
  ctx.fill();
  ctx.fillStyle = "#d39a5c";
  for (let i = 0; i < 3; i++) ctx.fillRect(x + 4, y + 4 + i * 8.5, T - 8, 6.5);
  ctx.strokeStyle = "#7a4c22";
  ctx.lineWidth = 2;
  rr(ctx, x + 1.5, y + 1.5, T - 3, T - 3, 3);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#8f5a2a";
  ctx.beginPath();
  ctx.moveTo(x + 4, y + 4);
  ctx.lineTo(x + T - 4, y + T - 4);
  ctx.stroke();
  // cracks
  ctx.strokeStyle = "#4a2a10";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  const o = (c * 5 + r * 3) % 7;
  ctx.moveTo(x + 8 + o, y + 2);
  ctx.lineTo(x + 12 + o, y + 9);
  ctx.lineTo(x + 9 + o, y + 14);
  ctx.lineTo(x + 15 + o, y + 19);
  ctx.moveTo(x + T - 3, y + 20 - o);
  ctx.lineTo(x + T - 10, y + 23 - o);
  ctx.lineTo(x + T - 13, y + 29 - o);
  ctx.stroke();
  ctx.fillStyle = "#5c3a1c";
  for (const [nx, ny] of [[5, 5], [T - 7, 5], [5, T - 7], [T - 7, T - 7]]) {
    ctx.beginPath();
    ctx.arc(x + nx + 1, y + ny + 1, 1.3, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawStove(ctx, x, y, t, c) {
  ctx.save();
  ctx.fillStyle = "#2b2627";
  ctx.fillRect(x, y, T, T);
  ctx.fillStyle = "#3d3637";
  ctx.fillRect(x, y, T, 7);
  ctx.strokeStyle = "#141112";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, T - 2, T - 2);
  const pulse = 0.65 + Math.sin(t * 4 + c * 0.9) * 0.25;
  glow(ctx, x + T / 2, y + 2, 26, "#ff5a1f", 0.35 * pulse);
  ctx.strokeStyle = `rgba(255,${90 + pulse * 60},40,${0.7 + pulse * 0.3})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(x + T / 2, y + 4, 12, 2.6, 0, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x + T / 2, y + 4, 6, 1.4, 0, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = "#6a5f60";
  ctx.beginPath();
  ctx.arc(x + T / 2, y + 20, 4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawConveyor(ctx, x, y, dir, t, lf, rt) {
  ctx.save();
  ctx.fillStyle = "#33302f";
  rr(ctx, x + (lf ? 0 : 1), y, T - (lf ? 0 : 1) - (rt ? 0 : 1), T, lf && rt ? 0 : 8);
  ctx.fill();
  ctx.fillStyle = "#4b4746";
  ctx.fillRect(x, y + 2, T, 7);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y + 2, T, 7);
  ctx.clip();
  ctx.strokeStyle = "#f2c94c";
  ctx.lineWidth = 2;
  const off = ((t * 95 * dir) % 12 + 12) % 12;
  for (let i = -1; i < 4; i++) {
    const cx = x + i * 12 + off;
    ctx.beginPath();
    ctx.moveTo(cx - 3 * dir, y + 3);
    ctx.lineTo(cx + 2 * dir, y + 5.5);
    ctx.lineTo(cx - 3 * dir, y + 8);
    ctx.stroke();
  }
  ctx.restore();
  for (const rx of [x + 8, x + T - 8]) {
    ctx.fillStyle = "#8d8784";
    ctx.beginPath();
    ctx.arc(rx, y + 20, 5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#5c5654";
    ctx.lineWidth = 1.5;
    const a = t * 10 * dir;
    ctx.beginPath();
    ctx.moveTo(rx + Math.cos(a) * 4, y + 20 + Math.sin(a) * 4);
    ctx.lineTo(rx - Math.cos(a) * 4, y + 20 - Math.sin(a) * 4);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDoor(ctx, x, y, ch, top, bottom, fade) {
  ctx.save();
  const col = ch === "A" ? "#d9544a" : "#4a7fd9";
  const dark = ch === "A" ? "#8e2c25" : "#284f94";
  ctx.fillStyle = "#e9d7b8";
  ctx.fillRect(x + 3, y, T - 6, T);
  ctx.fillStyle = "#d7bf98";
  for (let i = 0; i < 4; i++) ctx.fillRect(x + 4, y + 2 + i * 8, T - 8, 3);
  ctx.fillStyle = col;
  ctx.fillRect(x + 3, y + 12, T - 6, 8);
  ctx.strokeStyle = dark;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 3, y, T - 6, T);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 8px ui-rounded, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(ch === "A" ? "1" : "2", x + T / 2, y + 16.5);
  if (top) {
    ctx.fillStyle = "#7d6a58";
    ctx.fillRect(x + 1, y, T - 2, 4);
  }
  if (bottom) {
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.fillRect(x + 3, y + T - 3, T - 6, 3);
  }
  if (fade) {
    ctx.globalAlpha = fade * 0.5;
    ctx.fillStyle = "#fff";
    ctx.fillRect(x + 3, y, T - 6, T);
  }
  ctx.restore();
}

function drawPlate(ctx, x, y, ch, down, t) {
  ctx.save();
  const col = ch === "1" ? "#d9544a" : "#4a7fd9";
  ctx.fillStyle = "#7d7570";
  rr(ctx, x + 3, y - 3, T - 6, 6, 3);
  ctx.fill();
  const h = down ? 1.5 : 5;
  ctx.fillStyle = down ? "#7bd36a" : col;
  rr(ctx, x + 6, y - 3 - h, T - 12, h + 3, 3);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();
  if (down) glow(ctx, x + T / 2, y - 3, 16, "#8cff6a", 0.35 + Math.sin(t * 5) * 0.1);
  else {
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.fillRect(x + 9, y - 3 - h + 1, T - 20, 1.5);
  }
  ctx.restore();
}

function drawWater(R, g, c0, r0, c1, r1, t) {
  const ctx = R.ctx;
  ctx.save();
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      if (tile(g, c, r) !== "~") continue;
      const x = c * T, y = r * T;
      const surf = tile(g, c, r - 1) !== "~" && tile(g, c, r - 1) !== "f";
      const top = surf ? y + 4 : y;
      const gr = ctx.createLinearGradient(0, top, 0, y + T);
      const deep = clamp((r - findSurfaceRow(g, c, r)) / 5, 0, 1);
      gr.addColorStop(0, `rgba(${lerp(96, 50, deep)},${lerp(190, 130, deep)},${lerp(215, 180, deep)},0.62)`);
      gr.addColorStop(1, `rgba(${lerp(80, 40, deep)},${lerp(170, 110, deep)},${lerp(205, 170, deep)},0.7)`);
      ctx.fillStyle = gr;
      if (surf) {
        ctx.beginPath();
        ctx.moveTo(x, y + T);
        for (let i = 0; i <= 8; i++) {
          const px = x + (i / 8) * T;
          ctx.lineTo(px, y + 4 + Math.sin(px * 0.18 + t * 2.6) * 1.8 + Math.sin(px * 0.07 - t * 1.3) * 1.2);
        }
        ctx.lineTo(x + T, y + T);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(235,250,255,0.85)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= 8; i++) {
          const px = x + (i / 8) * T;
          const py = y + 4 + Math.sin(px * 0.18 + t * 2.6) * 1.8 + Math.sin(px * 0.07 - t * 1.3) * 1.2;
          if (i) ctx.lineTo(px, py);
          else ctx.moveTo(px, py);
        }
        ctx.stroke();
        // suds
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        for (let i = 0; i < 2; i++) {
          const bx = x + ((c * 11 + i * 17 + t * 6) % T);
          ctx.beginPath();
          ctx.arc(bx, y + 4 + Math.sin(bx * 0.18 + t * 2.6) * 1.8, 2.2 + i, 0, TAU);
          ctx.fill();
        }
      } else ctx.fillRect(x, y, T, T);
      // caustic glints
      if ((c + r) % 3 === 0) {
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.beginPath();
        ctx.ellipse(x + 16 + Math.sin(t * 1.4 + c) * 8, y + 16 + Math.cos(t * 1.1 + r) * 6, 7, 2, 0.3, 0, TAU);
        ctx.fill();
      }
    }
  ctx.restore();
}
function findSurfaceRow(g, c, r) {
  let rr0 = r;
  while (rr0 > 0 && tile(g, c, rr0 - 1) === "~") rr0--;
  return rr0;
}

// ------------------------------------------------------------------ entities
function drawExit(ctx, g, t) {
  const e = g.exit;
  const x = e.x, y = e.y;
  ctx.save();
  glow(ctx, x, y - 18, 42 + Math.sin(t * 2) * 4, "#ffe28a", 0.5);
  // jar body
  const w = 28, h = 34;
  ctx.fillStyle = "rgba(220,245,255,0.35)";
  rr(ctx, x - w / 2, y - h, w, h, 9);
  ctx.fill();
  // swirling goo inside
  ctx.save();
  rr(ctx, x - w / 2 + 2, y - h + 6, w - 4, h - 8, 7);
  ctx.clip();
  const gr = ctx.createLinearGradient(0, y - h, 0, y);
  gr.addColorStop(0, "rgba(255,170,215,0.4)");
  gr.addColorStop(1, "rgba(255,95,168,0.85)");
  ctx.fillStyle = gr;
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  for (let i = 0; i <= 10; i++) ctx.lineTo(x - w / 2 + (i / 10) * w, y - h * 0.45 + Math.sin(t * 3 + i) * 2);
  ctx.lineTo(x + w, y);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 30; i++) {
    const a = t * 2.5 + i * 0.35;
    const rad = i * 0.4;
    const px = x + Math.cos(a) * rad, py = y - h * 0.5 + Math.sin(a) * rad * 0.5 + 6;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = "rgba(90,140,170,0.9)";
  ctx.lineWidth = 2;
  rr(ctx, x - w / 2, y - h, w, h, 9);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  rr(ctx, x - w / 2 + 4, y - h + 8, 4, h - 16, 2);
  ctx.fill();
  // label
  ctx.fillStyle = "#fff6e0";
  rr(ctx, x - 10, y - 18, 20, 10, 2);
  ctx.fill();
  ctx.fillStyle = "#c42a7a";
  ctx.font = "bold 6.5px ui-rounded, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("EXIT", x, y - 12.6);
  // lid, tilted open (closes on win)
  const shut = g.won ? clamp((g.winT - 0.45) / 0.2, 0, 1) : 0;
  const ang = lerp(-0.9 + Math.sin(t * 2.4) * 0.06, 0, shut);
  ctx.save();
  ctx.translate(x - w / 2 - 1, y - h);
  ctx.rotate(ang);
  ctx.fillStyle = "#e05a4f";
  rr(ctx, 0, -6, w + 2, 7, 3);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  for (let i = 0; i < 4; i++) ctx.fillRect(3 + i * 7, -5, 3, 5);
  ctx.restore();
  ctx.restore();
  // sparkles
  for (let i = 0; i < 3; i++) {
    const a = t * 1.2 + i * 2.1;
    star(ctx, x + Math.cos(a) * 20, y - 22 + Math.sin(a * 1.3) * 12, 2 + Math.sin(t * 5 + i) * 1.2, "rgba(255,255,255,0.9)");
  }
}

function drawSign(ctx, s, t) {
  ctx.save();
  const x = s.x, y = s.y;
  ctx.fillStyle = "#8a5a33";
  ctx.fillRect(x - 2, y - 22, 4, 22);
  ctx.translate(x, y - 26);
  ctx.rotate(Math.sin(t * 1.5 + x) * 0.04);
  ctx.fillStyle = "rgba(0,0,0,0.15)";
  rr(ctx, -12, -9, 26, 19, 3);
  ctx.fill();
  ctx.fillStyle = "#fff4dc";
  rr(ctx, -13, -11, 26, 19, 3);
  ctx.fill();
  ctx.fillStyle = "#e05a4f";
  ctx.fillRect(-13, -11, 26, 4);
  ctx.strokeStyle = "#8a5a33";
  ctx.lineWidth = 1.5;
  rr(ctx, -13, -11, 26, 19, 3);
  ctx.stroke();
  ctx.fillStyle = "#5a3a20";
  ctx.font = "bold 11px ui-rounded, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 0, 0.5);
  ctx.restore();
}

function drawItems(R, g, t) {
  const ctx = R.ctx;
  for (const it of g.items) {
    const bob = it.dyn ? 0 : Math.sin(it.ph * 2.4) * 3;
    const blocked = it.block || it.cool > 0;
    ctx.save();
    if (blocked) ctx.globalAlpha = 0.75;
    if (!it.dyn) {
      ctx.fillStyle = "rgba(60,30,10,0.12)";
      ctx.beginPath();
      ctx.ellipse(it.x, it.hy + 15, 9 - bob * 0.6, 2.5, 0, 0, TAU);
      ctx.fill();
    }
    drawFlavour(ctx, it.type, it.x, it.y + bob, 22, t);
    ctx.restore();
  }
}

function drawGooDrops(R, g, t) {
  for (const d of g.goo) {
    if (d.taken) continue;
    drawGoo(R.ctx, d.x, d.y + Math.sin(t * 2.2 + d.ph) * 2.5, 18, t + d.ph);
  }
}

// ------------------------------------------------------------------ blob
function updateBlob(R, g, dt) {
  const b = R.blob;
  const p = g.p;
  const pw = powers(p);
  let tsx = 1, tsy = 1;
  if (p.dashT > 0) { tsx = 1.45; tsy = 0.72; }
  else if (p.pound) { tsx = 0.72; tsy = 1.4; }
  else if (p.cling === 1 || p.cling === -1) { tsx = 0.78; tsy = 1.16; }
  else if (p.cling === 2) { tsx = 1.18; tsy = 0.84; }
  else if (p.steamT > 0) { tsx = 1.12; tsy = 1.08; }
  else if (!p.onGround) {
    const s = clamp(Math.abs(p.vy) / 1300, 0, 0.28);
    tsy = 1 + s;
    tsx = 1 - s * 0.6;
  } else if (Math.abs(p.vx) > 40) {
    tsx = 1.04 + Math.sin(g.t * 18) * 0.03;
    tsy = 0.97 - Math.sin(g.t * 18) * 0.03;
  }
  if (pw.salt && !pw.soda && p.onGround) { tsy *= 0.92; tsx *= 1.06; }
  const kS = 340, dS = 13;
  b.vsx += ((tsx - b.sx) * kS - b.vsx * dS) * dt;
  b.vsy += ((tsy - b.sy) * kS - b.vsy * dS) * dt;
  b.sx += b.vsx * dt;
  b.sy += b.vsy * dt;
  b.sx = clamp(b.sx, 0.5, 1.7);
  b.sy = clamp(b.sy, 0.5, 1.7);
  b.blink -= dt;
  if (b.blink < -0.12) b.blink = 2 + Math.random() * 3;
  b.gulp = Math.max(0, b.gulp - dt);
  b.happy = Math.max(0, b.happy - dt);
  // look toward motion or nearby flavours
  let lx = p.face * 0.6 + clamp(p.vx / 300, -0.6, 0.6);
  let ly = clamp(p.vy / 700, -0.8, 0.8);
  let near = null, nd = 90;
  for (const it of g.items) {
    const d = Math.hypot(it.x - p.x, it.y - p.y);
    if (d < nd) { nd = d; near = it; }
  }
  b.mouth = 0;
  if (near && !near.block) {
    lx = clamp((near.x - p.x) / 40, -1, 1);
    ly = clamp((near.y - p.y) / 40, -1, 1);
    b.mouth = clamp(1 - nd / 90, 0, 1);
  }
  b.look = lerp(b.look, lx, Math.min(1, dt * 10));
  b.lookY = lerp(b.lookY, ly, Math.min(1, dt * 10));
  b.face = p.face;
  // dash trail
  if (p.dashT > 0 || p.pound || p.steamT > 0) b.trail.push({ x: p.x, y: p.y, a: 1, kind: p.dashT > 0 ? "dash" : p.pound ? "pound" : "steam" });
  for (const tr of b.trail) tr.a -= dt * 4;
  while (b.trail.length && b.trail[0].a <= 0) b.trail.shift();
}

function bodyColor(pw) {
  let c = BLOB;
  if (pw.chili) c = mix(c, "#ffb02e", 0.16);
  if (pw.ice) c = mix(c, "#c8f2ff", 0.22);
  if (pw.honey) c = mix(c, "#ffd84a", 0.14);
  if (pw.salt) c = mix(c, "#e6ece0", 0.18);
  return c;
}

function drawBlob(R, g, t) {
  const ctx = R.ctx;
  const p = g.p;
  const b = R.blob;
  const pw = powers(p);
  const color = bodyColor(pw);
  // trails
  for (const tr of b.trail) {
    ctx.globalAlpha = tr.a * 0.35;
    ctx.fillStyle = tr.kind === "dash" ? "#ff8a3a" : tr.kind === "steam" ? "#ffffff" : color;
    ctx.beginPath();
    ctx.ellipse(tr.x, tr.y, 12, 10, 0, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  let r = 14;
  let sx = b.sx, sy = b.sy;
  let cx = p.x, bottom = p.y + PH / 2;
  let alpha = 1;
  if (g.won) {
    // slurped into the jar
    const k = clamp(g.winT / 0.45, 0, 1);
    const e = g.exit;
    cx = lerp(p.x, e.x, k);
    bottom = lerp(p.y + PH / 2, e.y - 14, k);
    sx = lerp(sx, 0.4, k);
    sy = lerp(sy, 1.5, k) * (1 - k * 0.7);
    alpha = 1 - clamp((g.winT - 0.35) / 0.15, 0, 1);
    if (alpha <= 0) return;
  }
  if (g.dead) {
    const k = clamp((1 - g.deadT) / 0.25, 0, 1);
    sx = lerp(sx, 1.9, k);
    sy = lerp(sy, 0.3, k);
    alpha = clamp(g.deadT / 0.5, 0, 1);
  }
  const cling = p.cling;
  ctx.save();
  ctx.globalAlpha = alpha;
  // shadow
  if (p.onGround && !g.dead) {
    ctx.fillStyle = "rgba(40,20,10,0.18)";
    ctx.beginPath();
    ctx.ellipse(cx, bottom + 1, r * sx * 0.95, 3, 0, 0, TAU);
    ctx.fill();
  }
  if (pw.chili) glow(ctx, cx, bottom - r * sy, r * 2.4, "#ff5a1f", 0.3 + Math.sin(t * 6) * 0.06);
  if (pw.ice) glow(ctx, cx, bottom - r * sy, r * 2, "#bfeaff", 0.25);
  const cy = bottom - r * sy;
  // outline points
  const N = 18;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    const wob = 1 + Math.sin(t * 4.2 + i * 1.7) * 0.025 + Math.sin(t * 2.3 + i * 2.9) * 0.02;
    let px = cx + Math.cos(a) * r * sx * wob;
    let py = cy + Math.sin(a) * r * sy * wob;
    if (p.onGround && !g.won && py > bottom) py = bottom;
    if (cling === 1 && px > p.x + PW / 2 + 1) px = p.x + PW / 2 + 1;
    if (cling === -1 && px < p.x - PW / 2 - 1) px = p.x - PW / 2 - 1;
    if (cling === 2 && py < p.y - PH / 2 - 1) py = p.y - PH / 2 - 1;
    pts.push([px, py]);
  }
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i < N; i++) {
      const a = pts[i], n = pts[(i + 1) % N];
      const mx = (a[0] + n[0]) / 2, my = (a[1] + n[1]) / 2;
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.quadraticCurveTo(a[0], a[1], mx, my);
    }
    const a = pts[0], n = pts[1];
    ctx.quadraticCurveTo(a[0], a[1], (a[0] + n[0]) / 2, (a[1] + n[1]) / 2);
    ctx.closePath();
  };
  path();
  const gr = ctx.createRadialGradient(cx - r * 0.35 * sx, cy - r * 0.45 * sy, r * 0.1, cx, cy, r * 1.25 * Math.max(sx, sy));
  gr.addColorStop(0, mix(color, "#ffffff", 0.55));
  gr.addColorStop(0.55, color);
  gr.addColorStop(1, mix(color, "#1d4a12", 0.45));
  ctx.fillStyle = gr;
  ctx.fill();
  // belly contents swirling inside
  ctx.save();
  path();
  ctx.clip();
  p.belly.forEach((it, i) => {
    const a = t * 1.3 + i * 2.1;
    const bx = cx + Math.cos(a) * r * 0.38 * sx;
    const by = cy + r * 0.25 * sy + Math.sin(a) * r * 0.2 * sy;
    ctx.fillStyle = withA(FLAVOURS[it.type].color, 0.55);
    ctx.beginPath();
    ctx.arc(bx, by, r * 0.34, 0, TAU);
    ctx.fill();
  });
  if (pw.soda) {
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    for (let i = 0; i < 5; i++) {
      const ph = (t * 0.9 + i * 0.21) % 1;
      ctx.beginPath();
      ctx.arc(cx + Math.sin(i * 3.1 + t) * r * 0.5, bottom - ph * r * 2 * sy, 1.2 + ph * 1.2, 0, TAU);
      ctx.fill();
    }
  }
  if (pw.salt) {
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < 6; i++) ctx.fillRect(cx + Math.cos(i * 2.3) * r * 0.6 * sx, cy + Math.sin(i * 1.7) * r * 0.5 * sy, 1.6, 1.6);
  }
  ctx.restore();
  path();
  ctx.lineWidth = 2;
  ctx.strokeStyle = mix(color, "#12300a", 0.6);
  ctx.stroke();
  // gloss
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.42 * sx, cy - r * 0.5 * sy, r * 0.26 * sx, r * 0.14 * sy, -0.6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.arc(cx - r * 0.1 * sx, cy - r * 0.68 * sy, r * 0.07, 0, TAU);
  ctx.fill();
  if (pw.ice) {
    star(ctx, cx + r * 0.55 * sx, cy - r * 0.4 * sy, 2.4 + Math.sin(t * 5) * 1, "rgba(255,255,255,0.95)");
  }
  if (pw.honey) {
    // golden drip
    const dl = 3 + ((t * 1.5) % 1) * 4;
    ctx.fillStyle = "rgba(240,170,30,0.9)";
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.3 * sx, bottom - 1 + dl * 0.4, 2, dl * 0.5 + 1, 0, 0, TAU);
    ctx.fill();
  }
  // face
  const f = b.face;
  const eyeY = cy - r * 0.18 * sy;
  const lookX = b.look * 2.2, lookY = b.lookY * 1.8;
  const dead = g.dead;
  const happy = b.happy > 0 || g.won;
  for (const side of [-1, 1]) {
    const ex = cx + f * r * 0.22 * sx + side * r * 0.32 * sx;
    const er = r * 0.25;
    if (dead) {
      ctx.strokeStyle = "#1d1a24";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ex - 3, eyeY - 3);
      ctx.lineTo(ex + 3, eyeY + 3);
      ctx.moveTo(ex + 3, eyeY - 3);
      ctx.lineTo(ex - 3, eyeY + 3);
      ctx.stroke();
      continue;
    }
    if (happy) {
      ctx.strokeStyle = "#1d1a24";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(ex, eyeY + 1.5, er * 0.8, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      continue;
    }
    const blink = b.blink < 0 ? 0.12 : 1;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, er * 0.9, er * blink * (p.pound ? 0.7 : 1.05), 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(20,40,10,0.5)";
    ctx.lineWidth = 1;
    ctx.stroke();
    if (blink > 0.5) {
      ctx.fillStyle = "#1d1a24";
      ctx.beginPath();
      ctx.ellipse(ex + lookX, eyeY + lookY, er * 0.48, er * 0.56, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(ex + lookX - 1.2, eyeY + lookY - 1.4, 1.2, 0, TAU);
      ctx.fill();
    }
    if (pw.chili && !pw.ice) {
      // determined brows
      ctx.strokeStyle = "#3a1a10";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ex - 3.5, eyeY - er - 2 + side * f * -1.2);
      ctx.lineTo(ex + 3.5, eyeY - er - 2 - side * f * -1.2);
      ctx.stroke();
    }
  }
  // mouth
  const mx = cx + f * r * 0.24 * sx, my = cy + r * 0.32 * sy;
  ctx.fillStyle = "#3a1622";
  ctx.strokeStyle = "#1d1a24";
  ctx.lineWidth = 1.6;
  if (dead) {
    ctx.beginPath();
    ctx.ellipse(mx, my + 1, 3, 2, 0, 0, TAU);
    ctx.fill();
  } else if (b.gulp > 0) {
    ctx.beginPath();
    ctx.ellipse(mx, my, 4, 1.4, 0, 0, TAU);
    ctx.fill();
  } else if (b.mouth > 0.15) {
    const m = b.mouth;
    ctx.beginPath();
    ctx.ellipse(mx + f * m * 1.5, my, 2 + m * 3, 1.5 + m * 3.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#ff7a9a";
    ctx.beginPath();
    ctx.ellipse(mx + f * m * 1.5, my + m * 2, 1 + m * 1.8, 0.8 + m, 0, 0, TAU);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(mx, my - 1.5, 3, 0.25, Math.PI - 0.25);
    ctx.stroke();
  }
  // blush
  ctx.fillStyle = "rgba(255,120,140,0.35)";
  ctx.beginPath();
  ctx.ellipse(cx + f * r * 0.62 * sx, my - 1, 2.6, 1.6, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------ particles & events
function spawn(R, n, x, y, o) {
  for (let i = 0; i < n; i++) {
    const a = o.angle !== undefined ? o.angle + (Math.random() - 0.5) * (o.spread ?? TAU) : Math.random() * TAU;
    const sp = (o.speed || 100) * (0.4 + Math.random() * 0.8);
    R.parts.push({
      x: x + (Math.random() - 0.5) * (o.jx || 0),
      y: y + (Math.random() - 0.5) * (o.jy || 0),
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: (o.life || 0.6) * (0.6 + Math.random() * 0.6),
      max: 0,
      size: (o.size || 3) * (0.6 + Math.random() * 0.8),
      color: o.colors ? o.colors[(Math.random() * o.colors.length) | 0] : o.color || "#fff",
      kind: o.kind || "dot",
      grav: o.grav ?? 600,
      rot: Math.random() * TAU,
      vr: (Math.random() - 0.5) * 12,
      drag: o.drag ?? 1.5,
    });
    R.parts[R.parts.length - 1].max = R.parts[R.parts.length - 1].life;
  }
}

export function handleEvents(R, g, audio) {
  const p = g.p;
  for (const e of g.events) {
    switch (e.type) {
      case "jump":
        spawn(R, 5, e.x, e.y, { angle: -Math.PI / 2, spread: 2.4, speed: 70, color: "#f1dcc0", kind: "puff", life: 0.4, size: 4, grav: -20 });
        if (e.soda) spawn(R, 10, e.x, e.y - 6, { angle: Math.PI / 2, spread: 1.6, speed: 120, color: "#bff1ff", kind: "bubble", life: 0.6, size: 2.5, grav: -200 });
        R.blob.vsy += e.soda ? 7 : 5;
        R.blob.vsx -= 3;
        audio.play("jump", { soda: e.soda, salt: e.salt });
        break;
      case "land": {
        const pw = e.power || 0.4;
        spawn(R, 4 + pw * 8, e.x, e.y, { angle: -Math.PI / 2, spread: 3, speed: 90 + pw * 80, color: "#ecd6b6", kind: "puff", life: 0.45, size: 4 + pw * 3, grav: 0 });
        R.blob.vsy -= 6 * pw + 2;
        R.blob.vsx += 6 * pw + 2;
        if (e.salt) R.cam.shake = Math.max(R.cam.shake, 3 * pw);
        audio.play("land", { power: pw, salt: e.salt });
        break;
      }
      case "slurp": {
        const col = FLAVOURS[e.flavour].color;
        R.anims.push({ kind: "slurp", flavour: e.flavour, x: e.x, y: e.y, t: 0 });
        spawn(R, 8, e.x, e.y, { speed: 90, color: col, kind: "spark", life: 0.5, size: 3.5, grav: 0 });
        R.blob.gulp = 0.35;
        R.blob.happy = 0.5;
        const slot = Math.max(0, p.belly.length - 1);
        R.slotPulse[slot] = 1;
        audio.play("slurp");
        break;
      }
      case "spit":
        spawn(R, 8, e.x, e.y, { angle: Math.PI / 2 + (p.face > 0 ? 0.9 : -0.9), spread: 1.4, speed: 140, color: FLAVOURS[e.flavour].color, life: 0.45, size: 2.5 });
        R.blob.vsx += 6;
        R.slotPulse[p.belly.length] = -1;
        audio.play("spit");
        break;
      case "spitEmpty":
        toast(R, "Nothing in your belly to spit!");
        audio.play("full");
        break;
      case "melt":
        spawn(R, 10, e.x, e.y, { speed: 50, color: "#ffffff", kind: "puff", life: 0.9, size: 7, grav: -60 });
        spawn(R, 8, e.x, e.y, { angle: -Math.PI / 2, spread: 2, speed: 160, color: "#8fd2f2", kind: "drop", life: 0.6, size: 2.5 });
        audio.play("melt");
        break;
      case "sizzle":
        spawn(R, 1, e.x, e.y - 10, { speed: 20, color: "#ffffff", kind: "puff", life: 0.6, size: 4, grav: -50, jx: 20 });
        audio.play("sizzle", { gap: 120 });
        break;
      case "freeze":
        spawn(R, 5, e.x, e.y, { angle: -Math.PI / 2, spread: 2.5, speed: 90, colors: ["#ffffff", "#cdeeff"], kind: "spark", life: 0.55, size: 3, grav: 120, jx: 26 });
        audio.play("freeze", { gap: 60 });
        break;
      case "door":
        spawn(R, 14, e.x, e.y, { speed: 60, color: "#e8d6b8", kind: "puff", life: 0.8, size: 6, grav: -10, jy: 60, jx: 10 });
        R.cam.focus = { x: e.x, y: e.y, t: 1.1 };
        R.cam.shake = Math.max(R.cam.shake, 2.5);
        toast(R, "A door opened!");
        audio.play("door");
        break;
      case "plate":
        R.anims.push({ kind: "ring", x: e.x, y: e.y, t: 0, color: "#8cff6a", max: 36 });
        audio.play("plate");
        break;
      case "goo":
        spawn(R, 12, e.x, e.y, { speed: 130, colors: ["#ff6fb5", "#ffd1e8", "#ffffff"], kind: "spark", life: 0.6, size: 3.5, grav: 0 });
        R.anims.push({ kind: "text", x: e.x, y: e.y - 10, t: 0, text: `${e.n}/${g.goo.length}` });
        R.gooPulse = 1;
        R.blob.happy = 0.4;
        audio.play("goo", { n: e.n });
        break;
      case "win":
        spawn(R, 40, e.x, e.y - 20, { angle: -Math.PI / 2, spread: 2.2, speed: 320, colors: ["#ff6fb5", "#ffd24a", "#8fdc4e", "#5fc7e8", "#ffffff"], kind: "confetti", life: 1.6, size: 4, grav: 420 });
        audio.play("win");
        break;
      case "die":
        spawn(R, 16, e.x, e.y, { speed: 220, color: BLOB, life: 0.7, size: 4, grav: 700 });
        if (e.why === "burn") spawn(R, 10, e.x, e.y, { speed: 40, color: "#5a5050", kind: "puff", life: 1, size: 7, grav: -80 });
        R.cam.shake = Math.max(R.cam.shake, 5);
        audio.play(e.why === "burn" ? "burn" : "die");
        if (e.why === "burn") toast(R, "Too hot! Stoves need a chili belly.");
        break;
      case "crate":
        spawn(R, 8, e.x, e.y, { speed: 220, colors: ["#b98149", "#d39a5c", "#7a4c22"], kind: "chip", life: 0.9, size: 4, grav: 900 });
        spawn(R, 3, e.x, e.y, { speed: 30, color: "#e9d3b5", kind: "puff", life: 0.6, size: 7, grav: -20 });
        audio.play("crate", { gap: 30 });
        break;
      case "pound":
        R.anims.push({ kind: "ring", x: e.x, y: e.y, t: 0, color: "#ffffff", max: 4.2 * T });
        spawn(R, 18, e.x, e.y, { angle: -Math.PI / 2, spread: 3, speed: 260, color: "#ecd6b6", kind: "puff", life: 0.6, size: 6, grav: 200 });
        R.cam.shake = 12;
        R.blob.vsy -= 12;
        R.blob.vsx += 12;
        audio.play("pound");
        break;
      case "poundStart":
        audio.play("poundStart");
        break;
      case "dash":
        spawn(R, 10, e.x - e.dir * 10, e.y, { angle: e.dir > 0 ? Math.PI : 0, spread: 0.9, speed: 200, colors: ["#ff8a3a", "#ffd24a", "#ffffff"], kind: "spark", life: 0.4, size: 3, grav: 0 });
        R.cam.shake = Math.max(R.cam.shake, 3);
        audio.play("dash");
        break;
      case "steam":
        spawn(R, 12, e.x, e.y + 8, { speed: 70, color: "#ffffff", kind: "puff", life: 1, size: 8, grav: -30 });
        audio.play("steam");
        break;
      case "stick":
        spawn(R, 4, e.x, e.y, { speed: 50, color: "#f0a91c", life: 0.5, size: 2.5, grav: 300 });
        R.blob.vsx -= 4;
        audio.play("stick");
        break;
      case "pop":
        audio.play("pop");
        break;
      case "splash":
        spawn(R, 8 + (e.power || 0.5) * 12, e.x, e.y, { angle: -Math.PI / 2, spread: 1.6, speed: 260 * (0.6 + (e.power || 0.5)), colors: ["#cdefff", "#8fd2f2", "#ffffff"], kind: "drop", life: 0.7, size: 3, grav: 900 });
        R.anims.push({ kind: "ring", x: e.x, y: e.y + 4, t: 0, color: "#ffffff", max: 30, flat: true });
        audio.play("splash", { power: e.power });
        break;
      case "bonk":
        spawn(R, 4, e.x, e.y, { speed: 80, color: "#ffe9a0", kind: "spark", life: 0.4, size: 3, grav: 0 });
        audio.play("bonk");
        break;
      case "full":
        toast(R, `Belly full! Spit one out with ${R.keyNames.spit || "X"}.`);
        R.slotPulse = [-1, -1, -1];
        audio.play("full");
        break;
      case "respawn":
        spawn(R, 10, e.x, e.y, { speed: 60, color: "#ffffff", kind: "spark", life: 0.5, size: 3, grav: 0 });
        break;
      default:
        break;
    }
  }
}

export function toast(R, text, dur = 2.4) {
  R.toast = { text, t: 0, dur };
}

function updateParticles(R, dt) {
  for (const q of R.parts) {
    q.life -= dt;
    q.vx *= 1 - q.drag * dt;
    q.vy *= 1 - q.drag * dt;
    q.vy += q.grav * dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.rot += q.vr * dt;
  }
  R.parts = R.parts.filter((q) => q.life > 0);
  if (R.parts.length > 600) R.parts.splice(0, R.parts.length - 600);
  for (const a of R.anims) a.t += dt;
  R.anims = R.anims.filter((a) => a.t < (a.kind === "text" ? 1 : a.kind === "slurp" ? 0.22 : 0.6));
}

function drawParticles(R) {
  const ctx = R.ctx;
  for (const q of R.parts) {
    const k = q.life / q.max;
    ctx.globalAlpha = clamp(k * 1.5, 0, 1);
    ctx.fillStyle = q.color;
    switch (q.kind) {
      case "puff": {
        ctx.globalAlpha = clamp(k, 0, 1) * 0.7;
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.size * (1.6 - k * 0.8), 0, TAU);
        ctx.fill();
        break;
      }
      case "spark":
        star(ctx, q.x, q.y, q.size * (0.5 + k), q.color);
        break;
      case "chip":
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.rot);
        ctx.fillRect(-q.size, -q.size * 0.4, q.size * 2, q.size * 0.8);
        ctx.restore();
        break;
      case "confetti":
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.rot);
        ctx.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2);
        ctx.restore();
        break;
      case "bubble":
        ctx.strokeStyle = q.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.size, 0, TAU);
        ctx.stroke();
        break;
      case "drop":
        ctx.beginPath();
        ctx.ellipse(q.x, q.y, q.size * 0.7, q.size * 1.1, Math.atan2(q.vy, q.vx) + Math.PI / 2, 0, TAU);
        ctx.fill();
        break;
      default:
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.size * (0.4 + k * 0.6), 0, TAU);
        ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  for (const a of R.anims) {
    if (a.kind === "ring") {
      const k = a.t / 0.6;
      ctx.strokeStyle = withA(a.color, 1 - k);
      ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath();
      if (a.flat) ctx.ellipse(a.x, a.y, a.max * k + 4, (a.max * k + 4) * 0.25, 0, 0, TAU);
      else ctx.arc(a.x, a.y, a.max * Math.sqrt(k), 0, TAU);
      ctx.stroke();
    } else if (a.kind === "text") {
      const k = a.t;
      ctx.globalAlpha = 1 - k;
      ctx.font = "bold 12px ui-rounded, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#7a1a4a";
      ctx.strokeText(a.text, a.x, a.y - k * 24);
      ctx.fillStyle = "#fff";
      ctx.fillText(a.text, a.x, a.y - k * 24);
      ctx.globalAlpha = 1;
    }
  }
}

function drawSlurps(R, g, t) {
  const ctx = R.ctx;
  const p = g.p;
  for (const a of R.anims) {
    if (a.kind !== "slurp") continue;
    const k = clamp(a.t / 0.22, 0, 1);
    const e = k * k;
    const mx = p.x + p.face * 6, my = p.y + 2;
    const x = lerp(a.x, mx, e), y = lerp(a.y, my, e);
    // gooey strand
    ctx.strokeStyle = withA(BLOB, 0.8);
    ctx.lineWidth = 5 * (1 - k) + 1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.quadraticCurveTo((mx + x) / 2, (my + y) / 2 - 8, x, y);
    ctx.stroke();
    drawFlavour(ctx, a.flavour, x, y, 22 * (1 - e * 0.6), t, { glow: false });
  }
}

function drawSignBubbles(R, g, t) {
  const ctx = R.ctx;
  const p = g.p;
  for (const s of g.signs) {
    const d = Math.abs(s.x - p.x);
    const near = d < 70 && Math.abs(s.y - (p.y + PH / 2)) < 80;
    s.vis = lerp(s.vis || 0, near ? 1 : 0, 0.15);
    if (s.vis < 0.02) continue;
    const sp = worldToScreen(R, s.x, s.y - 44);
    let text = fillKeys(s.text, R.keyNames);
    text = text.charAt(0).toUpperCase() + text.slice(1);
    const fs = R.W < 500 ? 13 : 15;
    ctx.font = `600 ${fs}px ui-rounded, "Nunito", system-ui, sans-serif`;
    const maxW = Math.min(330, R.W - 30);
    const lines = wrap(ctx, text, maxW - 24);
    const lh = fs * 1.3;
    const bw = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 26);
    const bh = lines.length * lh + 18;
    let bx = clamp(sp.x - bw / 2, 10, R.W - bw - 10);
    let by = sp.y - bh - 8;
    if (by < 64) by = 64;
    ctx.save();
    ctx.globalAlpha = s.vis;
    ctx.translate(0, (1 - s.vis) * 8);
    ctx.fillStyle = "rgba(60,30,10,0.25)";
    rr(ctx, bx + 2, by + 4, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = "#fff8ea";
    rr(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.strokeStyle = "#c98b4f";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fff8ea";
    const tx = clamp(sp.x, bx + 16, bx + bw - 16);
    ctx.beginPath();
    ctx.moveTo(tx - 8, by + bh - 1);
    ctx.lineTo(tx, by + bh + 9);
    ctx.lineTo(tx + 8, by + bh - 1);
    ctx.fill();
    ctx.strokeStyle = "#c98b4f";
    ctx.beginPath();
    ctx.moveTo(tx - 8, by + bh);
    ctx.lineTo(tx, by + bh + 9);
    ctx.lineTo(tx + 8, by + bh);
    ctx.stroke();
    ctx.fillStyle = "#4a2e1a";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    lines.forEach((l, i) => ctx.fillText(l, bx + 13, by + 10 + i * lh));
    ctx.restore();
  }
}

export function fillKeys(text, names) {
  return text.replace(/\{(\w+)\}/g, (_, k) => names[k] || k);
}

function wrap(ctx, text, w) {
  const words = text.split(" ");
  const lines = [];
  let cur = "";
  for (const wd of words) {
    const tryL = cur ? cur + " " + wd : wd;
    if (ctx.measureText(tryL).width > w && cur) {
      lines.push(cur);
      cur = wd;
    } else cur = tryL;
  }
  if (cur) lines.push(cur);
  return lines;
}

function worldToScreen(R, x, y) {
  return { x: (x - R.cam.x) * R.scale + R.W / 2 + R.shakeX, y: (y - R.cam.y) * R.scale + R.H / 2 + R.shakeY };
}

// ------------------------------------------------------------------ HUD
function drawHUD(R, g, t, dt) {
  const ctx = R.ctx;
  const p = g.p;
  const pw = powers(p);
  const small = R.W < 520;
  const s = clamp(Math.min(R.W, R.H) / 760, 0.82, 1.5);
  const compact = R.W < 460;
  ctx.save();
  // belly panel
  const slot = 40 * s, gap = 8 * s, padX = 12 * s;
  const px = 12, py = 12;
  const panelW = padX * 2 + slot * 3 + gap * 2;
  const panelH = slot + 30 * s;
  ctx.fillStyle = "rgba(48,28,22,0.55)";
  rr(ctx, px, py, panelW, panelH, 16 * s);
  ctx.fill();
  ctx.fillStyle = "rgba(255,240,220,0.85)";
  ctx.font = `800 ${10 * s}px ui-rounded, system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("BELLY", px + padX, py + 6 * s);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,240,220,0.55)";
  ctx.fillText(`${R.keyNames.spit || "X"} spits last`, px + panelW - padX, py + 6 * s);
  for (let i = 0; i < 3; i++) {
    R.slotPulse[i] = R.slotPulse[i] > 0 ? Math.max(0, R.slotPulse[i] - dt * 3) : Math.min(0, R.slotPulse[i] + dt * 3);
    const sp = R.slotPulse[i];
    const cx = px + padX + i * (slot + gap) + slot / 2;
    const cy = py + 22 * s + slot / 2;
    const it = p.belly[i];
    const sc = 1 + Math.max(0, sp) * 0.35;
    const shake = sp < 0 ? Math.sin(t * 60) * 3 * -sp : 0;
    ctx.save();
    ctx.translate(cx + shake, cy);
    ctx.scale(sc, sc);
    if (it) {
      const col = FLAVOURS[it.type].color;
      const gr = ctx.createRadialGradient(0, -4, 2, 0, 0, slot / 2);
      gr.addColorStop(0, withA(col, 0.55));
      gr.addColorStop(1, withA(col, 0.25));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(0, 0, slot / 2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      drawFlavour(ctx, it.type, 0, 0, 25 * s, t, { glow: false });
      if (i === p.belly.length - 1) {
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.beginPath();
        ctx.arc(slot / 2 - 4, -slot / 2 + 4, 3.2 * s, 0, TAU);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.beginPath();
      ctx.arc(0, 0, slot / 2, 0, TAU);
      ctx.fill();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(255,240,220,0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }
  // active combos
  let cy = py + panelH + 8;
  for (const cb of COMBOS) {
    if (!pw[cb.id]) continue;
    const how = cb.id === "pound" ? `air + ${R.keyNames.down || "Down"}` : cb.id === "frost" ? "passive" : R.touch ? "button" : R.keyNames.act || "Z";
    const label = cb.name + "  " + how;
    ctx.font = `800 ${11 * s}px ui-rounded, system-ui, sans-serif`;
    const w = ctx.measureText(label).width + 40 * s;
    const ready = cb.id === "rocket" ? !p.dashUsed : cb.id === "steam" ? !p.steamUsed : true;
    ctx.fillStyle = ready ? "rgba(255,214,90,0.92)" : "rgba(120,100,80,0.75)";
    rr(ctx, px, cy, w, 24 * s, 12 * s);
    ctx.fill();
    drawFlavour(ctx, cb.a, px + 12 * s, cy + 12 * s, 13 * s, t, { glow: false });
    drawFlavour(ctx, cb.b, px + 22 * s, cy + 12 * s, 13 * s, t, { glow: false });
    ctx.fillStyle = "#3a2210";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, px + 32 * s, cy + 12.5 * s);
    cy += 28 * s;
  }
  // goo + timer (right side, leaving room for the pause button)
  const rx = compact ? R.W - 12 : R.W - (R.touch ? 114 : 62);
  const gy = compact ? 64 : 12;
  R.gooPulse = Math.max(0, R.gooPulse - dt * 2.5);
  ctx.fillStyle = "rgba(48,28,22,0.55)";
  const gw = 150 * s;
  rr(ctx, rx - gw, gy, gw, 44 * s, 14 * s);
  ctx.fill();
  for (let i = 0; i < g.goo.length; i++) {
    const filled = i < g.gooTaken;
    const sc = filled && i === g.gooTaken - 1 ? 1 + R.gooPulse * 0.6 : 1;
    drawGoo(ctx, rx - gw + 18 * s + i * 22 * s, gy + 22 * s, 17 * s * sc, t, filled);
  }
  ctx.fillStyle = "#fff3e0";
  ctx.font = `800 ${15 * s}px ui-rounded, system-ui, sans-serif`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  const par = g.def.par;
  ctx.fillStyle = g.time <= par ? "#fff3e0" : "#ffb199";
  ctx.fillText(fmtTime(g.time), rx - 12 * s, gy + 17 * s);
  ctx.font = `700 ${9 * s}px ui-rounded, system-ui, sans-serif`;
  ctx.fillStyle = "rgba(255,240,220,0.6)";
  ctx.fillText(`par ${fmtTime(par)}`, rx - 12 * s, gy + 33 * s);

  // room intro banner
  if (R.roomIntro > 0) {
    R.roomIntro -= dt;
    const k = R.roomIntro;
    const a = clamp(Math.min(k / 0.5, (2.6 - k) / 0.3), 0, 1);
    ctx.globalAlpha = a;
    const y = R.H * 0.24 - (1 - a) * 10;
    ctx.font = `900 ${small ? 24 : 34}px ui-rounded, "Nunito", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const title = g.def.name;
    const tw = ctx.measureText(title).width;
    ctx.fillStyle = "rgba(48,28,22,0.6)";
    rr(ctx, R.W / 2 - tw / 2 - 28, y - 34, tw + 56, 74, 20);
    ctx.fill();
    ctx.fillStyle = "#ffd24a";
    ctx.font = `800 ${small ? 11 : 13}px ui-rounded, system-ui, sans-serif`;
    ctx.fillText(`KITCHEN 1  ·  ROOM ${g.index + 1}`, R.W / 2, y - 16);
    ctx.font = `900 ${small ? 24 : 34}px ui-rounded, "Nunito", system-ui, sans-serif`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#5a2a14";
    ctx.strokeText(title, R.W / 2, y + 12);
    ctx.fillStyle = "#fff7ea";
    ctx.fillText(title, R.W / 2, y + 12);
    ctx.globalAlpha = 1;
  }
  // toast
  if (R.toast) {
    R.toast.t += dt;
    const k = R.toast.t;
    if (k > R.toast.dur) R.toast = null;
    else {
      const a = clamp(Math.min(k / 0.15, (R.toast.dur - k) / 0.4), 0, 1);
      ctx.globalAlpha = a;
      ctx.font = `800 ${small ? 13 : 15}px ui-rounded, system-ui, sans-serif`;
      const tw = ctx.measureText(R.toast.text).width;
      const y = R.H * (R.touch ? 0.62 : 0.8);
      ctx.fillStyle = "rgba(48,28,22,0.75)";
      rr(ctx, R.W / 2 - tw / 2 - 18, y - 18, tw + 36, 36, 18);
      ctx.fill();
      ctx.fillStyle = "#fff3e0";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(R.toast.text, R.W / 2, y + 1);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

export function fmtTime(s) {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r < 10 ? "0" : ""}${r.toFixed(1)}`;
}

// ------------------------------------------------------------------ frame
export function render(R, g, dt, opts = {}) {
  const ctx = R.ctx;
  const t = g.t;
  const sc = computeScale(R, g);
  if (Math.abs(sc - R.scale) > 1e-6) { R.scale = sc; R.tilesKey = R.bgKey = ""; }
  ensureBackdrop(R, g);
  ensureTiles(R, g);
  if (!opts.paused) {
    updateBlob(R, g, dt);
    updateParticles(R, dt);
  }
  // camera
  if (R.cam.focus) {
    R.cam.focus.t -= dt;
    if (R.cam.focus.t <= 0) R.cam.focus = null;
  }
  const ct = cameraTarget(R, g);
  const follow = 1 - Math.pow(0.0008, dt);
  R.cam.x = lerp(R.cam.x, ct.x, R.cam.focus ? follow * 0.5 : follow);
  R.cam.y = lerp(R.cam.y, ct.y, R.cam.focus ? follow * 0.5 : follow * 0.8);
  R.cam.shake = Math.max(0, R.cam.shake - dt * 30);
  R.shakeX = (Math.random() - 0.5) * R.cam.shake;
  R.shakeY = (Math.random() - 0.5) * R.cam.shake;

  const s = R.scale, dpr = R.dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#3a2418";
  ctx.fillRect(0, 0, R.W, R.H);
  // backdrop (parallax)
  const bg = R.bg;
  ctx.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
  const vw = R.W / s, vh = R.H / s;
  const bx = Math.min(0, -(R.cam.x - vw / 2) * PAR - 120);
  const by = Math.min(0, -(R.cam.y - vh / 2) * PAR - 120);
  ctx.drawImage(bg.cv, bx, by, bg.bw, bg.bh);
  // world
  const ox = R.W / 2 - R.cam.x * s + R.shakeX, oy = R.H / 2 - R.cam.y * s + R.shakeY;
  ctx.setTransform(s * dpr, 0, 0, s * dpr, ox * dpr, oy * dpr);
  // darker frame outside the room
  ctx.fillStyle = "rgba(40,22,14,0.55)";
  const rw = g.w * T, rh = g.h * T;
  ctx.fillRect(-2000, -2000, rw + 4000, 2000);
  ctx.fillRect(-2000, rh, rw + 4000, 2000);
  ctx.fillRect(-2000, 0, 2000, rh);
  ctx.fillRect(rw, 0, 2000, rh);
  ctx.drawImage(R.tiles, 0, 0, rw, rh);
  const c0 = Math.max(0, Math.floor((R.cam.x - R.W / s / 2) / T) - 1);
  const c1 = Math.min(g.w - 1, Math.ceil((R.cam.x + R.W / s / 2) / T) + 1);
  const r0 = Math.max(0, Math.floor((R.cam.y - R.H / s / 2) / T) - 1);
  const r1 = Math.min(g.h - 1, Math.ceil((R.cam.y + R.H / s / 2) / T) + 1);
  drawDynamicTiles(R, g, c0, r0, c1, r1, t);
  for (const sg of g.signs) drawSign(ctx, sg, t);
  drawExit(ctx, g, t);
  drawGooDrops(R, g, t);
  drawItems(R, g, t);
  drawBlob(R, g, t);
  drawSlurps(R, g, t);
  drawWater(R, g, c0, r0, c1, r1, t);
  drawParticles(R);
  // screen-space light + vignette
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vg = ctx.createRadialGradient(R.W / 2, R.H * 0.42, Math.min(R.W, R.H) * 0.35, R.W / 2, R.H / 2, Math.max(R.W, R.H) * 0.78);
  vg.addColorStop(0, "rgba(255,230,190,0)");
  vg.addColorStop(1, "rgba(70,30,10,0.38)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, R.W, R.H);
  drawSignBubbles(R, g, t);
  if (opts.hud !== false) drawHUD(R, g, t, opts.paused ? 0 : dt);
}

// ------------------------------------------------------------------ menu scene
export function renderMenu(R, t, dt, mode) {
  const ctx = R.ctx;
  const dpr = R.dpr;
  const key = `${R.W}:${R.H}:${dpr}`;
  if (R.menuKey !== key) {
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(R.W * dpr);
    cv.height = Math.ceil(R.H * dpr);
    const c = cv.getContext("2d");
    c.scale(dpr, dpr);
    const z = clamp(Math.min(R.W, R.H) / 700, 0.6, 1.6);
    c.save();
    c.scale(z, z);
    paintBackdrop(c, R.W / z, R.H / z, 99, { noClock: false });
    c.restore();
    R.menuBg = cv;
    R.menuKey = key;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.drawImage(R.menuBg, 0, 0, R.W, R.H);
  // counter along the bottom
  const cy = R.H * 0.8;
  const wg = ctx.createLinearGradient(0, cy, 0, cy + 16);
  wg.addColorStop(0, "#e9b17a");
  wg.addColorStop(1, "#b9773f");
  ctx.fillStyle = "#386a6e";
  ctx.fillRect(0, cy, R.W, R.H - cy);
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  for (let x = 0; x < R.W; x += 48) ctx.fillRect(x + 3, cy + 20, 42, R.H);
  ctx.fillStyle = wg;
  ctx.fillRect(0, cy, R.W, 16);
  ctx.fillStyle = "rgba(255,240,210,0.7)";
  ctx.fillRect(0, cy + 2, R.W, 2);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(0, cy + 16, R.W, 3);
  // a blob bouncing along the counter, with flavours bobbing nearby
  const z = clamp(Math.min(R.W, R.H) / 600, 0.7, 1.8);
  const span = R.W * 0.8;
  const ph = (t * 0.12) % 2;
  const xx = R.W * 0.1 + (ph < 1 ? ph : 2 - ph) * span;
  const hop = Math.abs(Math.sin(t * 3.2));
  const by = cy - 22 * z - hop * 60 * z;
  ctx.fillStyle = "rgba(40,20,10,0.2)";
  ctx.beginPath();
  ctx.ellipse(xx, cy + 1, 20 * z * (1 - hop * 0.4), 4 * z, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(xx, by);
  const sq = hop < 0.15 ? 1.25 - hop : 1 - (1 - hop) * 0.12;
  ctx.scale(sq, 1 / sq);
  drawBlobIcon(ctx, 0, 0, 24 * z, t, BLOB);
  ctx.restore();
  const types = ["chili", "honey", "soda", "ice", "salt"];
  types.forEach((ty, i) => {
    const x = R.W * (0.12 + i * 0.19);
    const y = cy - 30 * z - Math.sin(t * 2 + i) * 6 * z;
    drawFlavour(ctx, ty, x, y, 30 * z, t);
  });
  // drifting steam
  if (Math.random() < dt * 4) spawn(R, 1, Math.random() * R.W, cy - 5, { speed: 10, color: "#ffffff", kind: "puff", life: 2.5, size: 10, grav: -25 });
  updateParticles(R, dt);
  ctx.globalAlpha = 1;
  for (const q of R.parts) {
    const k = q.life / q.max;
    ctx.globalAlpha = k * 0.35;
    ctx.fillStyle = q.color;
    ctx.beginPath();
    ctx.arc(q.x, q.y, q.size * (2 - k), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const vg = ctx.createRadialGradient(R.W / 2, R.H * 0.4, Math.min(R.W, R.H) * 0.3, R.W / 2, R.H / 2, Math.max(R.W, R.H) * 0.8);
  vg.addColorStop(0, "rgba(255,230,190,0)");
  vg.addColorStop(1, mode === "dim" ? "rgba(50,25,10,0.65)" : "rgba(70,30,10,0.4)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, R.W, R.H);
  if (mode === "dim") {
    ctx.fillStyle = "rgba(40,20,10,0.25)";
    ctx.fillRect(0, 0, R.W, R.H);
  }
}
