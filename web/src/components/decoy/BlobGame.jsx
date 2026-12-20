import { useEffect, useRef, useState } from "react";

// Schlorp the Blob: you are a jelly blob. Slurp blobs smaller than you to
// grow, avoid bigger ones. Steer with the mouse / a finger (the blob follows
// the pointer) or with the arrow keys / WASD. Grow big enough and the world
// zooms out: next level. Best score is kept on this device.
//
// Everything is jelly: each blob has a springy outline that wobbles, squashes
// when it speeds up and stretches as it moves. Drops that come close grow a
// gooey neck, pull together and merge: the smaller one drains its volume into
// the bigger one through the neck. Blobs bigger than you frown and stare at
// you; smaller ones look away.
const BEST_KEY = "schlorp_blob_best";
const EDIBLE = ["#34d399", "#22d3ee", "#a3e635", "#60a5fa"];
const DANGER = ["#fb7185", "#f97316", "#e879f9"];
const PLAYER = "#a78bfa";

const N = 20; // springy points around each blob's outline
const TAU = Math.PI * 2;
const COS = Array.from({ length: N }, (_, i) => Math.cos((i / N) * TAU));
const SIN = Array.from({ length: N }, (_, i) => Math.sin((i / N) * TAU));
const DRAIN_TIME = 0.35; // seconds for a slurped blob to drain into another

function rand(a, b) { return a + Math.random() * (b - a); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function hexRgb(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); }
const mixRgb = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const tint = (c, k) => mixRgb(c, [255, 255, 255], k);
const EDIBLE_RGB = EDIBLE.map(hexRgb);
const DANGER_RGB = DANGER.map(hexRgb);
const PLAYER_RGB = hexRgb(PLAYER);

function makeBody(x, y, r, extra = {}) {
  return {
    x, y, r, vx: 0, vy: 0, pvx: 0, pvy: 0,
    o: new Float32Array(N), w: new Float32Array(N), ph: rand(0, TAU),
    dt: 0, ci: 0, into: null, k: 1, r0: r, dead: false,
    ...extra,
  };
}

// Jelly springs: each outline point is pulled back to the circle, tugged by
// its neighbours, and pushed by the blob's own acceleration (inertia), so a
// blob that speeds up squashes at the front and bulges at the back.
function jiggle(b, dt) {
  const inv = 1 / Math.max(dt, 1e-3);
  let ax = (b.vx - b.pvx) * inv, ay = (b.vy - b.pvy) * inv;
  const am = Math.hypot(ax, ay);
  if (am > 2500) { ax *= 2500 / am; ay *= 2500 / am; }
  b.pvx = b.vx; b.pvy = b.vy;
  const inert = 0.3 / Math.max(5, b.r);
  for (let i = 0; i < N; i++) {
    const prev = b.o[(i + N - 1) % N], next = b.o[(i + 1) % N];
    const f = -170 * b.o[i] - 6 * b.w[i] + 110 * (prev + next - 2 * b.o[i]) - (ax * COS[i] + ay * SIN[i]) * inert;
    b.w[i] += f * dt;
  }
  for (let i = 0; i < N; i++) b.o[i] = clamp(b.o[i] + b.w[i] * dt, -0.35, 0.45);
}

// Knock the jelly: a bulge towards `dir` (radians), or all round if dir is null.
function poke(b, amt, dir = null) {
  const m = rand(0, TAU);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    b.w[i] += dir === null ? amt * (0.6 + 0.4 * Math.cos(2 * a + m)) : amt * Math.max(0, Math.cos(a - dir)) ** 2;
  }
}

function bodyPath(ctx, b, t) {
  const sp = Math.hypot(b.vx, b.vy);
  const stretch = Math.min(0.12, sp / (b.r * 18 + 1));
  const va = Math.atan2(b.vy, b.vx);
  const px = new Array(N), py = new Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    const k = 1 + b.o[i]
      + 0.03 * Math.sin(a * 3 + t * 2.6 + b.ph)
      + 0.02 * Math.sin(a * 2 - t * 1.9 + b.ph * 1.7)
      + stretch * Math.cos(2 * (a - va));
    px[i] = b.x + COS[i] * b.r * k; py[i] = b.y + SIN[i] * b.r * k;
  }
  ctx.beginPath();
  ctx.moveTo((px[N - 1] + px[0]) / 2, (py[N - 1] + py[0]) / 2);
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    ctx.quadraticCurveTo(px[i], py[i], (px[i] + px[j]) / 2, (py[i] + py[j]) / 2);
  }
  ctx.closePath();
}

function drawBody(ctx, b, c, t) {
  bodyPath(ctx, b, t);
  const g = ctx.createRadialGradient(b.x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.05, b.x, b.y, b.r * 1.1);
  g.addColorStop(0, css(tint(c, 0.5)));
  g.addColorStop(0.6, css(c));
  g.addColorStop(1, css(c));
  ctx.fillStyle = g;
  ctx.fill();
  if (b.r < 3) return;
  ctx.beginPath();
  ctx.ellipse(b.x - b.r * 0.38, b.y - b.r * 0.42, b.r * 0.24, b.r * 0.13, -0.6, 0, TAU);
  ctx.fillStyle = "rgba(255,255,255,.5)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(b.x - b.r * 0.1, b.y - b.r * 0.58, b.r * 0.05, 0, TAU);
  ctx.fill();
}

// Gooey neck between two round drops (metaball bridge). `reach` is how far
// apart, in sums of radii, the neck still holds; it thins out towards there.
function bridge(ctx, x1, y1, r1, c1, x2, y2, r2, c2, reach) {
  const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
  const R = r1 + r2, maxD = R * reach;
  if (d >= maxD || d <= Math.abs(r1 - r2) || d < 1e-3 || r1 < 0.5 || r2 < 0.5) return;
  let u1 = 0, u2 = 0;
  if (d < R) {
    u1 = Math.acos(clamp((r1 * r1 + d * d - r2 * r2) / (2 * r1 * d), -1, 1));
    u2 = Math.acos(clamp((r2 * r2 + d * d - r1 * r1) / (2 * r2 * d), -1, 1));
  }
  const v = 0.55 * clamp((maxD - d) / (maxD - R * 0.8), 0, 1);
  const ab = Math.atan2(dy, dx), spread = Math.acos(clamp((r1 - r2) / d, -1, 1));
  const a1 = ab + u1 + (spread - u1) * v, a2 = ab - u1 - (spread - u1) * v;
  const a3 = ab + Math.PI - u2 - (Math.PI - u2 - spread) * v;
  const a4 = ab - Math.PI + u2 + (Math.PI - u2 - spread) * v;
  const P = (x, y, a, r) => [x + Math.cos(a) * r, y + Math.sin(a) * r];
  const p1 = P(x1, y1, a1, r1), p2 = P(x1, y1, a2, r1), p3 = P(x2, y2, a3, r2), p4 = P(x2, y2, a4, r2);
  const d13 = Math.hypot(p1[0] - p3[0], p1[1] - p3[1]);
  const hs = Math.min(v * 2.4, d13 / R) * Math.min(1, (d * 2) / R);
  const h1 = P(p1[0], p1[1], a1 - Math.PI / 2, r1 * hs), h2 = P(p2[0], p2[1], a2 + Math.PI / 2, r1 * hs);
  const h3 = P(p3[0], p3[1], a3 + Math.PI / 2, r2 * hs), h4 = P(p4[0], p4[1], a4 - Math.PI / 2, r2 * hs);
  ctx.beginPath();
  ctx.moveTo(p1[0], p1[1]);
  ctx.bezierCurveTo(h1[0], h1[1], h3[0], h3[1], p3[0], p3[1]);
  ctx.lineTo(p4[0], p4[1]);
  ctx.bezierCurveTo(h4[0], h4[1], h2[0], h2[1], p2[0], p2[1]);
  ctx.closePath();
  const gr = ctx.createLinearGradient(x1, y1, x2, y2);
  gr.addColorStop(0, css(c1));
  gr.addColorStop(1, css(c2));
  ctx.fillStyle = gr;
  ctx.fill();
}

function drawFace(ctx, b, p, isPlayer, t) {
  const r = b.r;
  if (r < 7) return;
  let lx = 0, ly = 0;
  if (isPlayer) {
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 5) { lx = b.vx / sp; ly = b.vy / sp; }
  } else {
    const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1;
    const s = b.dt * 2 - 1; // stare at you when bigger, look away when smaller
    lx = (dx / d) * s; ly = (dy / d) * s;
  }
  const ex = r * 0.3, ey = -r * 0.08, er = r * (isPlayer ? 0.2 : 0.17);
  const blink = isPlayer && (t + b.ph) % 3.7 < 0.12 ? 0.15 : 1;
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(b.x + s * ex, b.y + ey, er, er * blink, 0, 0, TAU); ctx.fillStyle = "#fff"; ctx.fill();
    if (blink === 1) {
      ctx.beginPath(); ctx.arc(b.x + s * ex + lx * er * 0.45, b.y + ey + ly * er * 0.45, er * 0.5, 0, TAU); ctx.fillStyle = "#111827"; ctx.fill();
    }
  }
  ctx.strokeStyle = "#1f0a12";
  ctx.lineCap = "round";
  if (!isPlayer && b.dt > 0.05) {
    // angry eyebrows
    ctx.globalAlpha = b.dt;
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(b.x + s * ex * 1.75, b.y + ey - er * 1.55);
      ctx.lineTo(b.x + s * ex * 0.35, b.y + ey - er * 0.75);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(b.x, b.y + r * 0.5, r * 0.17, 1.2 * Math.PI, 1.8 * Math.PI); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (isPlayer) {
    ctx.lineWidth = Math.max(1.2, r * 0.06);
    if (b.gulp > 0.05) {
      ctx.beginPath(); ctx.ellipse(b.x, b.y + r * 0.35, r * 0.13 * b.gulp + r * 0.03, r * 0.16 * b.gulp + r * 0.03, 0, 0, TAU);
      ctx.fillStyle = "#3b0764"; ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(b.x, b.y + r * 0.2, r * 0.17, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
    }
  } else if (b.dt < 0.5 && Math.hypot(p.x - b.x, p.y - b.y) < p.r * 5) {
    // small and the player is close: worried little "o"
    ctx.beginPath(); ctx.ellipse(b.x, b.y + r * 0.38, r * 0.07, r * 0.09, 0, 0, TAU); ctx.fillStyle = "#1f0a12"; ctx.fill();
  }
}

export default function BlobGame() {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const gameRef = useRef(null);
  const [hud, setHud] = useState({ score: 0, level: 1, state: "ready" });
  const [best, setBest] = useState(() => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } });

  const newGame = () => {
    const c = canvasRef.current;
    const W = c ? c.width / (window.devicePixelRatio || 1) : 600;
    const H = c ? c.height / (window.devicePixelRatio || 1) : 400;
    // Everything scales with the screen, so a big monitor isn't an empty field.
    const S = Math.max(0.7, Math.min(W, H) / 480);
    gameRef.current = {
      W, H, S,
      p: makeBody(W / 2, H / 2, 14 * S, { gulp: 0 }),
      blobs: [], pops: [], drops: [], target: null, keys: new Set(),
      score: 0, level: 1, state: "playing", spawnIn: 0, t: 0,
    };
    setHud({ score: 0, level: 1, state: "playing" });
  };

  // Size the canvas to its box (crisp on high-DPI screens).
  useEffect(() => {
    const wrap = wrapRef.current, c = canvasRef.current;
    if (!wrap || !c) return undefined;
    const fit = () => {
      const w = Math.max(240, wrap.clientWidth);
      const h = Math.max(240, wrap.clientHeight);
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      c.style.width = `${w}px`; c.style.height = `${h}px`;
      const g = gameRef.current;
      if (g) { g.W = w; g.H = h; g.p.x = Math.min(g.p.x, w); g.p.y = Math.min(g.p.y, h); }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // Main loop.
  useEffect(() => {
    if (!gameRef.current) {
      newGame();
      gameRef.current.state = "ready";
      setHud((h) => ({ ...h, state: "ready" }));
    }
    let raf = 0, last = performance.now();
    const colorOf = (b) => mixRgb(EDIBLE_RGB[b.ci % EDIBLE_RGB.length], DANGER_RGB[b.ci % DANGER_RGB.length], b.dt);
    const spawn = (g) => {
      const side = Math.floor(Math.random() * 4);
      // Sizes around the player's: mostly edible, some dangerous.
      const big = Math.random() < 0.28 + Math.min(0.12, g.level * 0.02);
      const r = big ? g.p.r * rand(1.1, 1.8) : g.p.r * rand(0.3, 0.85);
      const speed = rand(30, 70) * g.S * (big ? 0.8 : 1) * (1 + g.level * 0.06);
      let x, y;
      if (side === 0) { x = -r; y = rand(0, g.H); } else if (side === 1) { x = g.W + r; y = rand(0, g.H); }
      else if (side === 2) { x = rand(0, g.W); y = -r; } else { x = rand(0, g.W); y = g.H + r; }
      const ang = Math.atan2(rand(g.H * 0.2, g.H * 0.8) - y, rand(g.W * 0.2, g.W * 0.8) - x) + rand(-0.4, 0.4);
      const vx = Math.cos(ang) * speed, vy = Math.sin(ang) * speed;
      g.blobs.push(makeBody(x, y, r, { vx, vy, pvx: vx, pvy: vy, ci: Math.floor(Math.random() * 12), dt: big ? 1 : 0 }));
    };
    const splash = (g, x, y, n, c, size, speed) => {
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), s = speed * rand(0.4, 1);
        g.drops.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: size * rand(0.5, 1), c, t: 0, life: rand(0.35, 0.7) });
      }
    };
    // Jelly collision: push the two apart by size and bounce them off each
    // other (restitution e). Returns how hard they hit, about 0..1.
    const bump = (a, b, nx, ny, overlap, e) => {
      const ma = a.r * a.r, mb = b.r * b.r, m = ma + mb;
      a.x -= nx * overlap * (mb / m); a.y -= ny * overlap * (mb / m);
      b.x += nx * overlap * (ma / m); b.y += ny * overlap * (ma / m);
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rv >= 0) return 0;
      const j = (-(1 + e) * rv) / (1 / ma + 1 / mb);
      a.vx -= (j / ma) * nx; a.vy -= (j / ma) * ny;
      b.vx += (j / mb) * nx; b.vy += (j / mb) * ny;
      return Math.min(1, -rv / (200 * gameRef.current.S));
    };
    // Start draining `b` into `into` (a blob or the player).
    const slurp = (b, into, k) => {
      b.into = into; b.k = k; b.r0 = b.r;
      poke(into, 1.2 + Math.min(1.5, b.r / into.r), Math.atan2(b.y - into.y, b.x - into.x));
      poke(b, 1.5, Math.atan2(into.y - b.y, into.x - b.x));
    };

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const g = gameRef.current, c = canvasRef.current;
      if (!g || !c) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      g.t += dt;
      const ctx = c.getContext("2d");
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // background
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, g.W, g.H);
      ctx.strokeStyle = "rgba(148,163,184,.08)";
      ctx.lineWidth = 1;
      for (let x = 0; x < g.W; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, g.H); ctx.stroke(); }
      for (let y = 0; y < g.H; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(g.W, y); ctx.stroke(); }

      const p = g.p;
      const playing = g.state === "playing";
      if (playing) {
        // Steering: pointer target or keys.
        let ax = 0, ay = 0;
        if (g.keys.size) {
          if (g.keys.has("l")) ax -= 1; if (g.keys.has("r")) ax += 1;
          if (g.keys.has("u")) ay -= 1; if (g.keys.has("d")) ay += 1;
          const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
          g.target = null;
        } else if (g.target) {
          const dx = g.target.x - p.x, dy = g.target.y - p.y, d = Math.hypot(dx, dy);
          if (d > 4) { ax = dx / d * Math.min(1, d / (60 * g.S)); ay = dy / d * Math.min(1, d / (60 * g.S)); }
        }
        const maxV = (190 * g.S) / Math.sqrt(p.r / (14 * g.S));
        // After a hard bump you lose grip for a moment, so the bounce carries you.
        p.stun = Math.max(0, (p.stun || 0) - dt);
        const grip = Math.min(1, dt * 6) * (p.stun > 0 ? 0.15 : 1);
        p.vx += (ax * maxV - p.vx) * grip;
        p.vy += (ay * maxV - p.vy) * grip;
        p.x = Math.min(g.W - p.r * 0.5, Math.max(p.r * 0.5, p.x + p.vx * dt));
        p.y = Math.min(g.H - p.r * 0.5, Math.max(p.r * 0.5, p.y + p.vy * dt));
      } else if (g.state === "eaten") {
        // A bigger blob has you: you are sucked in and your volume drains into it.
        const e = g.eater;
        p.x += (e.x - p.x) * Math.min(1, dt * 4);
        p.y += (e.y - p.y) * Math.min(1, dt * 4);
        p.vx = e.vx; p.vy = e.vy;
        const dA = Math.min(p.r * p.r, (p.r0 * p.r0 * dt) / 0.5);
        p.r = Math.sqrt(Math.max(0, p.r * p.r - dA));
        e.r = Math.sqrt(e.r * e.r + dA);
        poke(e, 0.3, Math.atan2(p.y - e.y, p.x - e.x));
        if (p.r < 1 || e.dead) {
          g.state = "over";
          setHud({ score: g.score, level: g.level, state: "over" });
          if (g.score > best) { setBest(g.score); try { localStorage.setItem(BEST_KEY, String(g.score)); } catch {} }
        }
      } else {
        p.vx *= 0.9; p.vy *= 0.9;
      }
      jiggle(p, dt);
      p.gulp = Math.max(0, (p.gulp || 0) - dt * 4);

      // The field stays alive on the start and game-over screens too.
      g.spawnIn -= dt;
      if (g.spawnIn <= 0 && g.blobs.length < 16 + g.level * 2) { spawn(g); g.spawnIn = rand(0.35, 0.9) / (1 + g.level * 0.1); }

      const blobs = g.blobs;
      for (const b of blobs) {
        if (b.into) continue;
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.x < -b.r * 3 || b.x > g.W + b.r * 3 || b.y < -b.r * 3 || b.y > g.H + b.r * 3) b.dead = true;
      }
      // Drops that come close pull together; overlapping ones merge.
      for (let i = 0; i < blobs.length; i++) {
        const a = blobs[i];
        if (a.dead || a.into) continue;
        for (let j = i + 1; j < blobs.length; j++) {
          const b = blobs[j];
          if (b.dead || b.into) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, R = a.r + b.r;
          if (d > R * 3) continue;
          const nx = dx / d, ny = dy / d;
          const pull = 110 * g.S * (1 - d / (R * 3)) * dt;
          const wa = (b.r * b.r) / (a.r * a.r + b.r * b.r);
          a.vx += nx * pull * wa * 2; a.vy += ny * pull * wa * 2;
          b.vx -= nx * pull * (1 - wa) * 2; b.vy -= ny * pull * (1 - wa) * 2;
          if (d < R * 0.75) {
            const big = a.r >= b.r ? a : b, small = big === a ? b : a;
            if (Math.hypot(a.r, b.r) < p.r * 3 && !blobs.some((o) => o.into === small)) {
              // Merge: the drops' momentum is shared, and the small one drains into the big one.
              const w = (small.r * small.r) / (a.r * a.r + b.r * b.r);
              big.vx += (small.vx - big.vx) * w; big.vy += (small.vy - big.vy) * w;
              slurp(small, big, 1);
            } else if (d < R * 0.9) {
              // Too big to merge: squish and bounce apart.
              const hit = bump(a, b, nx, ny, R * 0.9 - d, 0.5);
              poke(a, 0.4 + hit, Math.atan2(ny, nx)); poke(b, 0.4 + hit, Math.atan2(-ny, -nx));
            }
          }
        }
      }
      // Volume transfer: a drained blob is sucked into its target and its area flows across.
      for (const b of blobs) {
        if (!b.into || b.dead) continue;
        const into = b.into;
        if (into.dead) { b.into = null; continue; }
        b.x += (into.x - b.x) * Math.min(1, dt * 5);
        b.y += (into.y - b.y) * Math.min(1, dt * 5);
        b.vx = into.vx; b.vy = into.vy;
        const dA = Math.min(b.r * b.r, (b.r0 * b.r0 * dt) / DRAIN_TIME);
        b.r = Math.sqrt(Math.max(0, b.r * b.r - dA));
        into.r = Math.sqrt(into.r * into.r + dA * b.k);
        poke(into, 0.25, Math.atan2(b.y - into.y, b.x - into.x));
        if (b.r < 1) b.dead = true;
      }

      for (const b of blobs) {
        if (b.dead) continue;
        // Colour and face follow size: bigger than you = dangerous.
        b.dt += ((b.r >= p.r * 0.95 ? 1 : 0) - b.dt) * Math.min(1, dt * 8);
        jiggle(b, dt);
        if (!playing || b.into) continue;
        const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy) || 1;
        if (b.r < p.r * 0.95 && d < (p.r + b.r) * 1.6) {
          // food near you gets sucked in
          const s = 140 * g.S * (1 - d / ((p.r + b.r) * 1.6)) * dt;
          b.vx -= (dx / d) * s; b.vy -= (dy / d) * s;
        }
        if (b.r < p.r * 0.95) {
          if (d < p.r + b.r * 0.6) {
            // Schlorp: area adds up, and flows across while the neck holds.
            g.score += Math.round(b.r * 2);
            g.pops.push({ x: b.x, y: b.y, r: b.r, color: colorOf(b), t: 0 });
            splash(g, (b.x + p.x) / 2, (b.y + p.y) / 2, 3, colorOf(b), b.r * 0.25, 120 * g.S);
            p.gulp = 1;
            slurp(b, p, 0.6);
          }
        } else if (d < (p.r + b.r) * 0.92) {
          // A bigger blob: the two jellies bump and squish (momentum by size),
          // and while you touch it, it sucks your volume through the neck.
          const nx = dx / d, ny = dy / d;
          const hit = bump(p, b, nx, ny, (p.r + b.r) * 0.92 - d, 0.7);
          if (hit > 0.3) p.stun = 0.25;
          poke(p, 0.6 + hit * 1.5, Math.atan2(ny, nx));
          poke(b, 0.4 + hit, Math.atan2(-ny, -nx));
          const dA = Math.min(p.r * p.r, p.r * p.r * 0.9 * dt + p.r * p.r * 0.06 * hit);
          p.r = Math.sqrt(p.r * p.r - dA);
          b.r = Math.sqrt(b.r * b.r + dA);
          b.touch = 0.15;
          if (p.r < 7 * g.S) {
            // Drained too small: it slurps the rest of you in.
            g.state = "eaten"; g.eater = b; p.r0 = p.r;
            for (const o of blobs) if (o.into === p) o.dead = true;
          }
        }
      }
      g.blobs = g.blobs.filter((b) => !b.dead);

      if (playing) {
        // Big enough: zoom out (everything shrinks), next level.
        if (p.r > Math.min(g.W, g.H) / 7) {
          const k = 0.5;
          p.r *= k;
          for (const b of g.blobs) { b.r *= k; b.r0 *= k; b.x = p.x + (b.x - p.x) * k; b.y = p.y + (b.y - p.y) * k; }
          g.level += 1;
          g.score += 100 * g.level;
          poke(p, 3);
        }
        setHudThrottled(g);
      }

      // draw: necks first, then bodies on top so the goo looks joined
      const showP = g.state !== "over";
      const list = g.blobs;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (a.into) {
          const into = a.into;
          bridge(ctx, a.x, a.y, a.r, colorOf(a), into.x, into.y, into.r, into === p ? PLAYER_RGB : colorOf(into), 4);
          continue;
        }
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j];
          if (b.into) continue;
          bridge(ctx, a.x, a.y, a.r, colorOf(a), b.x, b.y, b.r, colorOf(b), 1.9);
        }
        if (showP && a.dt < 0.5) bridge(ctx, p.x, p.y, p.r, PLAYER_RGB, a.x, a.y, a.r, colorOf(a), 1.5);
        else if (showP && (a.touch > 0 || g.eater === a)) bridge(ctx, p.x, p.y, p.r, PLAYER_RGB, a.x, a.y, a.r, colorOf(a), g.eater === a ? 4 : 1.25);
        a.touch = Math.max(0, (a.touch || 0) - dt);
      }
      for (const b of list) drawBody(ctx, b, colorOf(b), g.t);
      if (showP) drawBody(ctx, p, PLAYER_RGB, g.t);
      for (const b of list) if (!b.into) drawFace(ctx, b, p, false, g.t);
      if (showP) drawFace(ctx, p, p, true, g.t);

      // droplets
      for (let i = g.drops.length - 1; i >= 0; i--) {
        const q = g.drops[i];
        q.t += dt;
        if (q.t > q.life) { g.drops.splice(i, 1); continue; }
        q.x += q.vx * dt; q.y += q.vy * dt;
        q.vx *= 1 - dt * 3; q.vy *= 1 - dt * 3;
        const k = 1 - q.t / q.life;
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (0.4 + 0.6 * k), 0, TAU);
        ctx.fillStyle = css(q.c, k); ctx.fill();
      }
      // pops (slurp rings)
      for (let i = g.pops.length - 1; i >= 0; i--) {
        const q = g.pops[i];
        q.t += dt;
        if (q.t > 0.35) { g.pops.splice(i, 1); continue; }
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (1 + q.t * 3), 0, TAU);
        ctx.strokeStyle = css(q.color, (1 - q.t / 0.35) * 0.6); ctx.lineWidth = 2; ctx.stroke();
      }
    };
    let hudAt = 0;
    const setHudThrottled = (g) => {
      const now = performance.now();
      if (now - hudAt < 120 && g.state === "playing") return;
      hudAt = now;
      setHud({ score: g.score, level: g.level, state: g.state });
    };
    raf = requestAnimationFrame(frame);
    const onVis = () => { last = performance.now(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", onVis); };
  }, [best]);

  // Keys (only while the page has no text field focused).
  useEffect(() => {
    const map = { ArrowLeft: "l", a: "l", A: "l", ArrowRight: "r", d: "r", D: "r", ArrowUp: "u", w: "u", W: "u", ArrowDown: "d", s: "d", S: "d" };
    const typing = (e) => { const t = e.target; return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable); };
    const down = (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const g = gameRef.current;
      if (!g) return;
      if ((e.key === " " || e.key === "Enter") && g.state !== "playing") { e.preventDefault(); if (g.state !== "eaten") newGame(); return; }
      const k = map[e.key];
      if (!k) return;
      e.preventDefault();
      if (g.state === "ready") { g.state = "playing"; setHud((h) => ({ ...h, state: "playing" })); }
      g.keys.add(k);
    };
    const up = (e) => { const k = map[e.key]; const g = gameRef.current; if (k && g) g.keys.delete(k); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);

  const pointer = (e) => {
    const g = gameRef.current, c = canvasRef.current;
    if (!g || !c) return;
    const r = c.getBoundingClientRect();
    g.target = { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e) => {
    const g = gameRef.current;
    if (!g) return;
    if (g.state === "ready") { g.state = "playing"; setHud((h) => ({ ...h, state: "playing" })); }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    pointer(e);
  };

  return (
    <div data-testid="decoy-blob" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, fontSize: 13, color: "var(--muted)" }}>
        <span><strong style={{ color: "var(--text)" }}>{hud.score}</strong> pts</span>
        <span>Level <strong style={{ color: "var(--text)" }}>{hud.level}</strong></span>
        <span>Best <strong style={{ color: "var(--text)" }}>{Math.max(best, hud.score)}</strong></span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={newGame}><i className="bi bi-arrow-counterclockwise" /> New game</button>
      </div>
      <div ref={wrapRef} style={{ position: "relative", flex: 1, minHeight: 0, borderRadius: 14, overflow: "hidden", border: "1px solid var(--border)" }}>
        <canvas ref={canvasRef} data-testid="decoy-blob-canvas"
          onPointerDown={onDown} onPointerMove={(e) => { if (e.pointerType === "mouse" || e.buttons) pointer(e); }}
          style={{ position: "absolute", inset: 0, display: "block", touchAction: "none", cursor: "crosshair" }} />
        {(hud.state === "ready" || hud.state === "over") && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(15,23,42,.45)", color: "#fff", textAlign: "center", padding: 20 }}>
            <div>
              <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.02em" }}>{hud.state === "over" ? "Schlorped!" : "Schlorp the Blob"}</div>
              <div style={{ fontSize: 13, opacity: 0.85, marginTop: 6, maxWidth: 320 }}>
                {hud.state === "over" ? `You scored ${hud.score}. A bigger blob got you.` : "Slurp up smaller blobs to grow. Angry ones with frowns are bigger than you: stay away. Move with your finger, the mouse or the arrow keys."}
              </div>
              <button type="button" className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => { newGame(); }}>{hud.state === "over" ? "Play again" : "Play"}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
