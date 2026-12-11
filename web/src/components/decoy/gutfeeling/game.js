// Gut Feeling: the simulation. No drawing here (see render.js) and no React.
// A "game" object g holds one day inside Bellow's stomach; the persistent
// save (coins, growth, upgrades, journal, achievements) is g.save.

import { THINGS, MONSTERS, SNACKS, STAGES, ACHIEVEMENTS, DAY_LENGTH, UPGRADES } from "./data.js";
import { makeJelly, pokeJelly, jiggle, clamp, TAU } from "./art.js";

export const WORLD_H = 400;
export const WALL = 22;
export const CORNER = 80;
const rand = (a, b) => a + Math.random() * (b - a);

export function newSave() {
  return {
    v: 1, day: 1, coins: 0, growth: 0, stage: 0,
    upgrades: { pool: 0, fins: 0, magnet: 0, gland: 0, conveyor: 0, immune: 0, valve: 0 },
    seen: {}, ach: {},
    stats: { eaten: 0, digested: 0, spat: 0, monsters: 0, coinsTotal: 0, burps: 0, days: 0, bestGrade: "" },
    tutorialDone: false, pendingEvolve: 0,
  };
}

export function allJournalIds() {
  return [...Object.keys(SNACKS).map((k) => "s:" + k), ...Object.keys(THINGS).map((k) => "t:" + k), ...Object.keys(MONSTERS).map((k) => "m:" + k)];
}

// ------------------------------------------------------------------ setup
export function createGame(save, play) {
  const g = {
    save, play: play || (() => {}),
    W: 600, H: WORLD_H, t: 0,
    dayTime: 0, dayLen: DAY_LENGTH,
    hunger: 62, happy: 60, health: 100,
    items: [], monsters: [], cells: [], parts: [], texts: [], bubbles: [], drops: [],
    player: { x: 300, y: 250, vx: 0, vy: 0, r: 19, jelly: makeJelly(), carry: null, fx: 1, fy: 0, hurt: 0, face: { lookX: 0, lookY: 0, blink: 0, mood: "" }, blinkT: 2, yumT: 0 },
    keys: new Set(), joy: { active: false, dx: 0, dy: 0 },
    menu: { state: "cool", timer: 2.2, options: [], max: 1, appear: 0, hover: -1, full: 0 },
    out: { mouth: 0, mood: "neutral", moodT: 0, wiggle: 0, sick: 0, blink: 0, blinkT: 3, flying: null, spits: [], burpT: 0, say: "", sayT: 0 },
    shake: 0, wobble: 0, flash: 0, eso: 0,
    mealEnergy: 0, recent: [],
    day: { snacks: [], digested: 0, spat: 0, coins: 0, monsters: 0, growth: 0, foods: new Set(), hungerSum: 0, hungerN: 0, bursts: 0, startHealth: 100, minHealth: 100 },
    events: [],
    tut: save.tutorialDone ? -1 : 0, tutT: 0, grabbedOnce: false,
    over: null,
    valves: [], gland: null,
  };
  pokeJelly(g.player.jelly, 1.5);
  setWorldWidth(g, 600);
  g.player.x = g.W / 2; g.player.y = g.H * 0.45;
  makeCells(g);
  if (g.tut === 0) emit(g, "tip", 0);
  return g;
}

function emit(g, type, data) { g.events.push({ type, data }); }

export function setWorldWidth(g, W) {
  W = clamp(Math.round(W), 300, 820);
  if (g.geo && Math.abs(W - g.W) < 1) return;
  const k = g.W ? W / g.W : 1;
  for (const o of [...g.items, ...g.monsters, ...g.cells, g.player]) o.x *= k;
  g.W = W;
  buildGeo(g);
}

export function buildGeo(g) {
  const { W, H } = g, u = g.save.upgrades;
  const poolW = Math.min(110 + 32 * u.pool, W * 0.5);
  g.geo = {
    floorY: H - 64,
    poolL: W / 2 - poolW / 2, poolR: W / 2 + poolW / 2,
    poolBottom: H - WALL,
  };
  g.geo.acidY = g.geo.floorY + 7;
  const old = g.valves || [];
  g.valves = [{ x: WALL + 4, y: H * 0.36, side: -1, open: 0 }];
  if (u.valve >= 1) g.valves.push({ x: W - WALL - 4, y: H * 0.36, side: 1, open: 0 });
  g.valves.forEach((v, i) => { if (old[i]) v.open = old[i].open; });
  g.gland = u.gland > 0 ? { x: WALL + 6, y: H * 0.66, r: 70 + 30 * u.gland, rate: [0, 5.5, 3.8, 2.4][u.gland], pulse: 0, targets: [] } : null;
}

function makeCells(g) {
  g.cells = [];
  const n = g.save.upgrades.immune;
  for (let i = 0; i < n; i++) g.cells.push({ x: g.W / 2 + rand(-60, 60), y: g.H * 0.3, vx: 0, vy: 0, r: 9, cd: 0, jelly: makeJelly(), a: (i / Math.max(1, n)) * TAU });
}

// --------------------------------------------------------------- physics
function collideWalls(g, o, r) {
  const { W, H } = g, m = WALL, R = CORNER;
  let hit = 0;
  const minX = m + r, maxX = W - m - r, minY = m + r;
  // corners
  const cxL = m + R, cxR = W - m - R, cyT = m + R;
  if (o.y < cyT && (o.x < cxL || o.x > cxR)) {
    const cx = o.x < cxL ? cxL : cxR;
    const dx = o.x - cx, dy = o.y - cyT, d = Math.hypot(dx, dy), lim = R - r;
    if (d > lim && lim > 0) {
      const nx = dx / d, ny = dy / d;
      o.x = cx + nx * lim; o.y = cyT + ny * lim;
      const vn = o.vx * nx + o.vy * ny;
      if (vn > 0) { o.vx -= vn * nx * 1.4; o.vy -= vn * ny * 1.4; hit = vn; }
    }
  }
  if (o.x < minX) { hit = Math.max(hit, -o.vx); o.x = minX; if (o.vx < 0) o.vx *= -0.4; }
  if (o.x > maxX) { hit = Math.max(hit, o.vx); o.x = maxX; if (o.vx > 0) o.vx *= -0.4; }
  if (o.y < minY) { hit = Math.max(hit, -o.vy); o.y = minY; if (o.vy < 0) o.vy *= -0.4; }
  const geo = g.geo;
  const overPool = o.x > geo.poolL && o.x < geo.poolR;
  if (!overPool && o.y > geo.floorY - r) {
    hit = Math.max(hit, o.vy);
    o.y = geo.floorY - r;
    if (o.vy > 0) o.vy *= -0.25;
    o.onFloor = true;
  } else o.onFloor = false;
  if (overPool) {
    if (o.y > geo.floorY) { o.x = clamp(o.x, geo.poolL + r * 0.6, geo.poolR - r * 0.6); }
    if (o.y > geo.poolBottom - r) { o.y = geo.poolBottom - r; if (o.vy > 0) o.vy = 0; }
  }
  // pool lips
  for (const lx of [geo.poolL, geo.poolR]) {
    const dx = o.x - lx, dy = o.y - geo.floorY, d = Math.hypot(dx, dy), lim = r + 5;
    if (d < lim && d > 0.01) {
      const nx = dx / d, ny = dy / d;
      o.x = lx + nx * lim; o.y = geo.floorY + ny * lim;
      const vn = o.vx * nx + o.vy * ny;
      if (vn < 0) { o.vx -= vn * nx * 1.3; o.vy -= vn * ny * 1.3; }
    }
  }
  return hit;
}

function separate(a, b, ra, rb, ma, mb, bounce = 0.3) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy), min = ra + rb;
  if (d >= min || d < 0.001) return 0;
  const nx = dx / d, ny = dy / d, over = min - d;
  const ia = mb / (ma + mb), ib = ma / (ma + mb);
  a.x -= nx * over * ia; a.y -= ny * over * ia;
  b.x += nx * over * ib; b.y += ny * over * ib;
  const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rv < 0) {
    const j = -(1 + bounce) * rv / (1 / ma + 1 / mb);
    a.vx -= (j / ma) * nx; a.vy -= (j / ma) * ny;
    b.vx += (j / mb) * nx; b.vy += (j / mb) * ny;
  }
  return -rv;
}

// ------------------------------------------------------------- spawning
function spawnThing(g, id, x, y, vx = 0, vy = 0) {
  const d = THINGS[id];
  const it = {
    id, cat: d.cat, x, y, vx, vy, r: d.r, mass: d.mass || 1,
    rot: rand(0, TAU), vr: rand(-2, 2), sq: 0, state: "free", dig: 0, born: g.t,
    fuse: d.cat === "poison" ? (g.tut >= 0 && g.tut < 5 ? 40 : 17 - g.save.stage * 1.5) : 0,
    fuseMax: 0, eat: 0, neut: 0, spit: null,
  };
  it.fuseMax = it.fuse;
  g.items.push(it);
  see(g, "t:" + id);
  return it;
}

export function spawnMonster(g, kind, x, y, small = false) {
  const d = MONSTERS[kind];
  const m = {
    kind, x, y, vx: rand(-40, 40), vy: 60, r: small ? d.r * 0.68 : d.r, small,
    dir: rand(0, TAU), stun: 0, state: "drift", timer: rand(1.5, 3), charge: 0, bite: 0,
    chew: 0, seed: rand(0, 10), target: null, wander: rand(0, TAU), born: g.t, spawnT: 0.6,
  };
  g.monsters.push(m);
  see(g, "m:" + kind);
  return m;
}

function see(g, key) {
  if (g.save.seen[key]) return;
  g.save.seen[key] = 1;
  emit(g, "seen", key);
  if (allJournalIds().every((k) => g.save.seen[k])) award(g, "journal");
}

export function award(g, id) {
  if (g.save.ach[id]) return;
  g.save.ach[id] = Date.now();
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  emit(g, "ach", a);
  g.play("fanfare");
}

function part(g, x, y, o) {
  if (g.parts.length > 400) g.parts.shift();
  g.parts.push({ x, y, vx: 0, vy: 0, t: 0, life: 0.6, r: 3, color: "#fff", kind: "dot", grav: 0, ...o });
}
function burst(g, x, y, n, color, speed = 120, o = {}) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), s = rand(0.3, 1) * speed;
    part(g, x, y, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: rand(1.5, 4), life: rand(0.35, 0.8), color, ...o });
  }
}
function text(g, x, y, str, color = "#fff", size = 15) {
  g.texts.push({ x, y, str, color, size, t: 0, life: 1.3 });
}

// ------------------------------------------------------------------ menu
function makeOptions(g) {
  const stage = g.save.stage;
  if (g.tut === 0) return ["berries", "dragonfly"];
  if (g.tut === 3) return ["burr"];
  if (g.tut >= 1 && g.tut < 5) return ["berries", "dragonfly", "honeycomb"].slice(0, 2);
  const pool = Object.entries(SNACKS).filter(([, s]) => s.stage <= stage);
  const n = 3;
  const out = [];
  const weight = ([, s]) => s.w * (s.stage === stage ? 1.7 : 1) * (s.stage < stage - 1 ? 0.5 : 1);
  for (let k = 0; k < n && out.length < pool.length; k++) {
    const left = pool.filter(([id]) => !out.includes(id));
    let sum = left.reduce((a, e) => a + weight(e), 0), r = Math.random() * sum;
    for (const e of left) { r -= weight(e); if (r <= 0) { out.push(e[0]); break; } }
  }
  // make sure there is something properly edible on the menu
  const foodish = (id) => THINGS[SNACKS[id].gives[0][0]].cat === "food";
  if (!out.some(foodish)) {
    const f = pool.filter(([id, s]) => foodish(id) && s.stage === stage);
    if (f.length) out[(Math.random() * out.length) | 0] = f[(Math.random() * f.length) | 0][0];
  }
  return out;
}

export function pickOption(g, i) {
  const mn = g.menu;
  if (mn.state !== "open" || !mn.options[i]) return false;
  mn.state = "eat";
  g.out.flying = { id: mn.options[i], idx: i, t: 0 };
  g.play("pick");
  return true;
}

function eatSnack(g, id) {
  const s = SNACKS[id];
  g.play("chomp");
  g.day.snacks.push(id);
  g.save.stats.eaten++;
  see(g, "s:" + id);
  award(g, "first");
  if (id === "lighthouse") award(g, "lighthouse");
  if (id === "boat") award(g, "boat");
  if (id === "galleon") award(g, "galleon");
  let delay = 0.35;
  for (const [tid, n] of s.gives) for (let k = 0; k < n; k++) { g.drops.push({ kind: "thing", id: tid, at: delay }); delay += 0.14; }
  const tutNoMon = g.tut >= 0 && g.tut < 4;
  if (s.mon && !tutNoMon) {
    const bonus = 1 + (g.dayTime / g.dayLen) * 0.4;
    for (const [kind, ch] of s.mon) if (Math.random() < ch * bonus && g.monsters.length < 8) { g.drops.push({ kind: "mon", id: kind, at: delay + 0.2 }); delay += 0.3; }
  }
  const bad = s.gives.some(([tid]) => THINGS[tid].cat === "poison" || THINGS[tid].cat === "junk");
  setMood(g, bad ? "grimace" : "happy", 1.4);
  g.out.wiggle = bad ? 0.3 : 1;
  say(g, bad ? pickStr(["Hmm... crunchy?", "Tastes funny.", "Ew. Too late."]) : pickStr(["Nom!", "Yummy!", "Mmmf!", "More!"]));
}
const pickStr = (a) => a[(Math.random() * a.length) | 0];
function setMood(g, mood, t) { g.out.mood = mood; g.out.moodT = t; }
function say(g, s, t = 1.6) { g.out.say = s; g.out.sayT = t; }

// -------------------------------------------------------------- actions
export function grab(g) {
  const p = g.player;
  if (g.over) return;
  if (p.carry) { release(g, true); return; }
  // stunned parasite nearby? slurp it
  for (const m of g.monsters) if (m.stun > 0 && Math.hypot(m.x - p.x, m.y - p.y) < p.r + m.r + 26) { slurpMonster(g, m); return; }
  let best = null, bd = 1e9;
  for (const it of g.items) {
    if (it.state !== "free" || it.cat === "coin") continue;
    const d = Math.hypot(it.x - p.x, it.y - p.y) - it.r - p.r;
    if (d < 28 && d < bd) { bd = d; best = it; }
  }
  if (best) {
    best.state = "carried"; p.carry = best;
    g.grabbedOnce = true;
    g.play("grab");
    pokeJelly(p.jelly, 1.2, Math.atan2(best.y - p.y, best.x - p.x));
  } else {
    g.play("click");
    pokeJelly(p.jelly, 0.8);
  }
}

function release(g, byPlayer) {
  const p = g.player, it = p.carry;
  if (!it) return;
  p.carry = null;
  it.state = "free";
  it.vx = p.vx * 0.9 + p.fx * 40; it.vy = p.vy * 0.9 + p.fy * 40;
  if (byPlayer) {
    g.play("drop");
    const v = nearestValve(g, it, 80);
    if (v) startSpit(g, it, v);
  }
}

function nearestValve(g, it, range) {
  let best = null, bd = range + it.r;
  for (const v of g.valves) { const d = Math.hypot(v.x - it.x, v.y - it.y); if (d < bd) { bd = d; best = v; } }
  return best;
}

function startSpit(g, it, v) {
  if (g.player.carry === it) g.player.carry = null;
  it.state = "spit"; it.spit = { v, t: 0, x0: it.x, y0: it.y };
}

function slurpMonster(g, m) {
  const d = MONSTERS[m.kind];
  const n = m.small ? Math.max(1, d.coins - 1) : d.coins;
  for (let i = 0; i < n; i++) spawnThing(g, "coin", m.x + rand(-6, 6), m.y + rand(-6, 6), rand(-120, 120), rand(-160, -40));
  burst(g, m.x, m.y, 18, m.kind === "worm" ? "#bef264" : m.kind === "bug" ? "#facc15" : "#fdba74", 200);
  part(g, m.x, m.y, { kind: "ring", r: m.r, life: 0.4, color: "#fff" });
  text(g, m.x, m.y - m.r - 8, "SCHLORP!", "#fef08a", 17);
  g.monsters.splice(g.monsters.indexOf(m), 1);
  g.play("slurp");
  g.day.monsters++; g.save.stats.monsters++;
  pokeJelly(g.player.jelly, 2);
  g.player.yumT = 0.8;
  if (g.save.stats.monsters >= 10) award(g, "germ10");
  if (g.save.stats.monsters >= 50) award(g, "germ50");
}

function burstPoison(g, it, where) {
  const d = THINGS[it.id];
  const dmg = d.dmg;
  g.health -= dmg; g.happy -= 8;
  g.day.bursts++;
  burst(g, it.x, it.y, 26, "#a3e635", 160, { kind: "smoke", r: 6, life: 1.1, grav: -30 });
  burst(g, it.x, it.y, 12, "#c026d3", 220);
  part(g, it.x, it.y, { kind: "ring", r: it.r * 2, life: 0.5, color: "#a3e635" });
  text(g, it.x, it.y - 20, `-${dmg} health`, "#fca5a5", 17);
  g.shake = Math.max(g.shake, 10); g.flash = 0.5; g.wobble = 1;
  g.play("burst");
  setMood(g, "hurt", 1.8); g.out.sick = 1; say(g, pickStr(["Ugh... my tummy!", "Owwie!", "Bleurgh!"]));
  it.dead = true;
  if (where === "pool") g.play("sizzle");
}

function digestDone(g, it) {
  const d = THINGS[it.id];
  const geo = g.geo;
  if (it.cat === "food") {
    const before = g.hunger;
    g.hunger = Math.min(100, g.hunger + d.energy);
    let happy = 1 + (d.happy || 0);
    const fresh = !g.recent.includes(it.id);
    if (fresh) happy += 3;
    g.recent.push(it.id); if (g.recent.length > 4) g.recent.shift();
    g.happy = Math.min(100, g.happy + happy);
    const mult = 0.5 + g.happy / 100;
    const grow = d.energy * mult + Math.max(0, before + d.energy - 100) * 0.5;
    g.save.growth += grow; g.day.growth += grow;
    g.day.digested++; g.save.stats.digested++;
    g.day.foods.add(it.id);
    if (g.day.foods.size >= 6) award(g, "gourmet");
    if (g.save.stats.digested >= 50) award(g, "digest50");
    burst(g, it.x, geo.acidY, 14, "#fef08a", 150, { grav: 60, vy: -120 });
    burst(g, it.x, geo.acidY, 6, "#86efac", 100, { kind: "star", r: 5, life: 0.9, vy: -90 });
    text(g, it.x, geo.acidY - 18, `+${d.energy}`, "#fde68a", 16);
    if (fresh && g.day.digested > 1) text(g, it.x, geo.acidY - 36, "Variety!", "#f0abfc", 13);
    g.play("digest");
    g.mealEnergy += d.energy;
    setMood(g, "happy", 0.8); g.out.wiggle = Math.max(g.out.wiggle, 0.5);
    if (g.mealEnergy >= 38) { g.mealEnergy = 0; g.out.burpT = 0.35 + Math.random() * 0.6; }
    checkEvolve(g);
  } else if (it.cat === "junk") {
    g.happy = Math.max(0, g.happy - 4);
    burst(g, it.x, geo.acidY, 10, "#a8a29e", 100, { kind: "smoke", r: 5, life: 0.9, grav: -40 });
    text(g, it.x, geo.acidY - 18, "Blech. -4 happy", "#e7e5e4", 13);
    g.play("sizzle");
    setMood(g, "grimace", 1);
  } else if (it.cat === "coin") {
    text(g, it.x, geo.acidY - 18, "Coin melted!", "#fde68a", 12);
    g.play("sizzle");
  }
  it.dead = true;
}

function checkEvolve(g) {
  const s = g.save, next = STAGES[s.stage + 1 + s.pendingEvolve];
  if (next && s.growth >= next.growth) {
    s.pendingEvolve++;
    emit(g, "toast", `${STAGES[s.stage].name} Bellow is growing... it will evolve tonight!`);
    g.play("evolve");
    g.out.wiggle = 1.5; setMood(g, "happy", 3);
  }
}

// ------------------------------------------------------------------ step
export function step(g, dt) {
  g.t += dt;
  const p = g.player, geo = g.geo, u = g.save.upgrades;
  const tutorialHold = g.tut >= 0 && g.tut < 5;
  if (!g.over) {
    if (!tutorialHold) g.dayTime += dt;
    const drain = tutorialHold ? 0.08 : 0.58 + 0.08 * g.save.stage + 0.2 * (g.dayTime / g.dayLen);
    g.hunger = Math.max(0, g.hunger - drain * dt);
    if (g.hunger <= 0) { g.health -= 1.3 * dt; g.happy -= 1.2 * dt; if (Math.random() < dt * 0.4) say(g, "So... hungry..."); }
    else if (g.hunger < 25) g.happy -= 0.5 * dt;
    g.happy = clamp(g.happy, 0, 100);
    g.health = clamp(g.health, 0, 100);
    g.day.minHealth = Math.min(g.day.minHealth, g.health);
    g.day.hungerSum += g.hunger * dt; g.day.hungerN += dt;
    if (g.health <= 0) { g.over = { reason: "health" }; emit(g, "dayEnd", "health"); g.play("lose"); }
    else if (g.dayTime >= g.dayLen) { g.over = { reason: "time" }; emit(g, "dayEnd", "time"); }
  }

  stepMenu(g, dt);
  stepOutside(g, dt);

  // drops from the esophagus
  for (let i = g.drops.length - 1; i >= 0; i--) {
    const d = g.drops[i];
    d.at -= dt;
    if (d.at > 0) continue;
    g.drops.splice(i, 1);
    const x = g.W / 2 + rand(-18, 18), y = WALL + 8;
    if (d.kind === "thing") {
      const it = spawnThing(g, d.id, x, y, rand(-70, 70), rand(120, 200));
      it.sq = 0.6;
    } else {
      spawnMonster(g, d.id, x, y + 10);
      text(g, x, y + 40, "Parasite!", "#fca5a5", 15);
      g.play("charge");
    }
    g.eso = 1;
    if (!d.quiet) { g.wobble = Math.min(1.4, g.wobble + 0.35); g.play("gulp", 0.25); }
  }

  // ---- player
  let ix = 0, iy = 0;
  if (g.keys.has("l")) ix -= 1; if (g.keys.has("r")) ix += 1;
  if (g.keys.has("u")) iy -= 1; if (g.keys.has("d")) iy += 1;
  if (g.joy.active) { ix += g.joy.dx; iy += g.joy.dy; }
  let il = Math.hypot(ix, iy);
  if (il > 1) { ix /= il; iy /= il; il = 1; }
  if (g.over) { ix = iy = 0; il = 0; }
  const heavy = p.carry ? 1 + (p.carry.mass - 1) * 0.13 : 1;
  const maxV = (175 + 26 * u.fins) / heavy;
  const rate = il > 0.05 ? 6 : 2.2;
  p.vx += (ix * maxV - p.vx) * Math.min(1, dt * rate);
  p.vy += (iy * maxV - p.vy) * Math.min(1, dt * rate);
  if (il > 0.2) { p.fx += (ix / il - p.fx) * Math.min(1, dt * 10); p.fy += (iy / il - p.fy) * Math.min(1, dt * 10); const fl = Math.hypot(p.fx, p.fy) || 1; p.fx /= fl; p.fy /= fl; }
  p.x += p.vx * dt; p.y += p.vy * dt;
  collideWalls(g, p, p.r);
  // hovering over acid: it stings, bounce up
  const overPool = p.x > geo.poolL && p.x < geo.poolR;
  const lim = overPool ? geo.acidY - p.r * 0.45 : geo.floorY - p.r;
  if (p.y > lim) { p.y = lim; if (p.vy > 0) p.vy = overPool ? -p.vy * 0.6 - 40 : 0; if (overPool && Math.random() < 0.3) { burst(g, p.x, geo.acidY, 2, "#d9f99d", 60, { vy: -60 }); g.play("sizzle", 0.6); } }
  p.hurt = Math.max(0, p.hurt - dt);
  p.yumT = Math.max(0, p.yumT - dt);
  jiggle(p.jelly, p.vx, p.vy, p.r, dt);
  p.blinkT -= dt;
  if (p.blinkT < 0) { p.face.blink = 0.12; p.blinkT = rand(1.8, 4.5); }
  p.face.blink = Math.max(0, p.face.blink - dt);
  const sp = Math.hypot(p.vx, p.vy);
  const lx = sp > 10 ? p.vx / Math.max(sp, 60) : 0, ly = sp > 10 ? p.vy / Math.max(sp, 60) : 0;
  p.face.lookX += (clamp(lx, -1, 1) - p.face.lookX) * Math.min(1, dt * 8);
  p.face.lookY += (clamp(ly, -1, 1) - p.face.lookY) * Math.min(1, dt * 8);
  p.face.mood = p.hurt > 0 ? "ouch" : p.yumT > 0 ? "yum" : p.carry && p.carry.mass > 2 ? "strain" : "";

  // carried thing follows in front
  if (p.carry) {
    const it = p.carry;
    const tx = p.x + p.fx * (p.r + it.r - 3), ty = p.y + p.fy * (p.r + it.r - 3);
    it.vx = (tx - it.x) * 14; it.vy = (ty - it.y) * 14;
    it.x += it.vx * dt; it.y += it.vy * dt;
    it.rot += p.vx * dt * 0.01;
    collideWalls(g, it, it.r);
    if (Math.hypot(it.x - tx, it.y - ty) > 70) release(g, false);
    // poison or junk pushed straight into a valve mouth
    const v = it.cat === "poison" || it.cat === "junk" ? nearestValve(g, it, 22) : null;
    if (v) startSpit(g, it, v);
  }

  stepItems(g, dt);
  stepMonsters(g, dt);
  stepCells(g, dt);
  stepFx(g, dt);
  stepTutorial(g, dt);

  // valves suction (level 2)
  for (const v of g.valves) v.open = Math.max(0, v.open - dt * 2.5);
  g.eso = Math.max(0, g.eso - dt * 2);
  g.shake = Math.max(0, g.shake - dt * 30);
  g.wobble = Math.max(0, g.wobble - dt * 1.2);
  g.flash = Math.max(0, g.flash - dt * 1.5);
}

function stepMenu(g, dt) {
  const mn = g.menu;
  mn.appear = Math.min(1, mn.appear + dt * 3);
  if (g.over) return;
  if (mn.state === "cool") {
    mn.timer -= dt;
    if (mn.timer <= 0) {
      if (g.hunger > 96 && g.tut < 0) { say(g, "Too full! Need to digest...", 1.8); mn.timer = 3; return; }
      if (g.tut === 2 || g.tut === 4) { mn.timer = 0.5; return; } // hold during these tips
      mn.options = makeOptions(g);
      const prog = g.dayTime / g.dayLen;
      mn.max = g.tut >= 0 ? 999 : Math.max(4.2, 7.5 - g.save.stage * 0.4 - prog * 1.8);
      mn.timer = mn.max; mn.state = "open"; mn.appear = 0;
      g.play("menu");
    }
  } else if (mn.state === "open") {
    if (g.tut < 0) mn.timer -= dt;
    if (mn.timer <= 0) pickOption(g, 0);
  } else if (mn.state === "eat") {
    const f = g.out.flying;
    f.t += dt / 0.75;
    if (f.t >= 1) {
      g.out.flying = null;
      eatSnack(g, f.id);
      mn.state = "cool";
      mn.options = [];
      const clutter = g.items.filter((i) => i.state === "free").length;
      mn.timer = 2.4 + Math.random() * 1.6 + Math.max(0, clutter - 18) * 0.25 + (g.tut >= 0 ? 2 : 0);
    }
  }
}

function stepOutside(g, dt) {
  const o = g.out;
  o.moodT -= dt;
  if (o.moodT <= 0) o.mood = g.hunger < 20 ? "sad" : g.health < 30 ? "grimace" : "neutral";
  o.wiggle = Math.max(0, o.wiggle - dt * 0.9);
  o.sick = Math.max(0, o.sick - dt * 0.4);
  o.sayT -= dt;
  o.blinkT -= dt;
  if (o.blinkT < 0) { o.blink = 0.15; o.blinkT = rand(2, 5); }
  o.blink = Math.max(0, o.blink - dt);
  const target = g.menu.state === "eat" && g.out.flying ? (g.out.flying.t > 0.4 ? 1 : 0.4) : g.menu.state === "open" ? 0.15 : 0;
  o.mouth += (target - o.mouth) * Math.min(1, dt * 12);
  if (o.burpT > 0) {
    o.burpT -= dt;
    if (o.burpT <= 0) {
      setMood(g, "burp", 1.1); say(g, "BUUURP!", 1.2);
      g.play("burp"); g.wobble = 1.2; g.shake = Math.max(g.shake, 4);
      g.happy = Math.min(100, g.happy + 2);
      g.save.stats.burps++;
      if (g.save.stats.burps >= 20) award(g, "burps");
      for (let i = 0; i < 10; i++) g.bubbles.push({ x: g.W / 2 + rand(-80, 80), y: g.geo.floorY - rand(0, 100), r: rand(4, 10), vy: -rand(80, 160), life: 0, big: true });
    }
  }
  for (let i = o.spits.length - 1; i >= 0; i--) { o.spits[i].t += dt; if (o.spits[i].t > 1.6) o.spits.splice(i, 1); }
}

function stepItems(g, dt) {
  const geo = g.geo, p = g.player, u = g.save.upgrades;
  const digestRate = 1 + 0.4 * u.pool;
  const magnetR = 38 + 34 * u.magnet;
  const items = g.items;
  for (const it of items) {
    if (it.dead) continue;
    it.sq = Math.max(0, it.sq - dt * 3);
    if (it.state === "carried") { tickFuse(g, it, dt); continue; }
    if (it.state === "spit") {
      const s = it.spit; s.t += dt / 0.4;
      const k = Math.min(1, s.t);
      it.x = s.x0 + (s.v.x - s.x0) * k * k; it.y = s.y0 + (s.v.y - s.y0) * k * k;
      it.rot += dt * 10;
      s.v.open = Math.max(s.v.open, 0.5 + k * 0.5);
      if (s.t >= 1) finishSpit(g, it);
      continue;
    }
    if (it.state === "eaten") { it.eat += dt / 1.2; if (it.eat >= 1) it.dead = true; continue; }
    if (it.state === "digest") {
      const time = it.cat === "food" ? 2.4 : it.cat === "junk" ? 7 : it.cat === "coin" ? 1.2 : 0.6;
      it.dig += (dt / time) * digestRate;
      it.vy += (22 - it.vy) * Math.min(1, dt * 2); it.vx *= Math.exp(-dt * 3);
      it.x += it.vx * dt; it.y += it.vy * dt;
      it.x = clamp(it.x, geo.poolL + 4, geo.poolR - 4);
      it.y = Math.min(it.y, geo.poolBottom - it.r * (1 - it.dig));
      it.rot += dt * 0.8;
      if (Math.random() < dt * 8) g.bubbles.push({ x: it.x + rand(-it.r, it.r), y: it.y, r: rand(2, 4.5), vy: -rand(40, 90), life: 0 });
      if (it.cat === "poison" && it.dig >= 1) burstPoison(g, it, "pool");
      else if (it.dig >= 1) digestDone(g, it);
      continue;
    }
    // free
    tickFuse(g, it, dt);
    if (it.dead) continue;
    it.vy += 150 * dt;
    const drag = Math.exp(-dt * 1.1);
    it.vx *= drag; it.vy *= drag;
    if (it.onFloor) {
      it.vx *= Math.exp(-dt * 3.5);
      if (u.conveyor > 0) {
        const dir = it.x < geo.poolL ? 1 : it.x > geo.poolR ? -1 : 0;
        const target = dir * (22 + 18 * u.conveyor);
        if (dir && Math.abs(it.vx) < Math.abs(target)) it.vx += (target - it.vx) * Math.min(1, dt * 3) / Math.max(1, it.mass * 0.5);
      }
      it.vr = it.vx / it.r;
    } else it.vr *= Math.exp(-dt);
    it.x += it.vx * dt; it.y += it.vy * dt;
    it.rot += it.vr * dt;
    const vyBefore = it.vy;
    const hit = collideWalls(g, it, it.r);
    if (hit > 90 && it.onFloor && vyBefore > 90) { it.sq = Math.min(1, hit / 260); if (g.t - it.born < 4) g.play("plop", 0.06); }
    // into the acid
    if (it.x > geo.poolL && it.x < geo.poolR && it.y > geo.acidY) {
      it.state = "digest"; it.dig = 0; it.sq = 0.8;
      g.play("squish", 0.08);
      for (let k = 0; k < 6; k++) part(g, it.x + rand(-8, 8), geo.acidY, { vx: rand(-80, 80), vy: rand(-170, -80), r: rand(2, 4), color: "#d9f99d", grav: 400, life: 0.7 });
      if (it.cat === "poison") { it.dig = 0; text(g, it.x, geo.acidY - 20, "Oh no!", "#f0abfc", 14); }
      continue;
    }
    // coins: magnet + slurp
    if (it.cat === "coin") {
      const dx = p.x - it.x, dy = p.y - it.y, d = Math.hypot(dx, dy);
      const mr = u.magnet >= 4 ? 260 : magnetR;
      if (d < mr + p.r && g.t - it.born > 0.35) { const f = (1 - d / (mr + p.r)) * 900 + 100; it.vx += (dx / d) * f * dt; it.vy += (dy / d) * f * dt; }
      if (d < p.r + it.r && g.t - it.born > 0.25) {
        const val = THINGS[it.id].value;
        g.day.coins += val;
        it.dead = true;
        g.play(it.id === "gem" ? "gem" : "coin", 0.04);
        text(g, it.x, it.y - 12, `+${val}`, "#fde047", 14);
        burst(g, it.x, it.y, 5, "#fef08a", 90, { kind: "star", r: 3 });
        p.yumT = 0.3;
      }
    }
    // poison/junk touching a valve gets spat
    if (it.cat === "poison" || it.cat === "junk") {
      const v = nearestValve(g, it, 14);
      if (v) startSpit(g, it, v);
      else if (u.valve >= 2 && it.cat === "poison") {
        const v2 = nearestValve(g, it, 150);
        if (v2) { const dx = v2.x - it.x, dy = v2.y - it.y, d = Math.hypot(dx, dy) || 1; it.vx += (dx / d) * 260 * dt; it.vy += (dy / d) * 260 * dt - 150 * dt; }
      }
    }
  }
  // gland: melts nearby poison into coins
  if (g.gland) {
    const gl = g.gland;
    gl.pulse += dt; gl.targets = [];
    for (const it of items) {
      if (it.dead || it.cat !== "poison" || (it.state !== "free" && it.state !== "carried")) continue;
      if (Math.hypot(it.x - gl.x, it.y - gl.y) < gl.r + it.r) {
        it.neut += dt / gl.rate;
        gl.targets.push(it);
        if (Math.random() < dt * 10) part(g, it.x + rand(-it.r, it.r), it.y + rand(-it.r, it.r), { color: "#bef264", r: 2, vy: -30, life: 0.5 });
        if (it.neut >= 1) {
          it.dead = true;
          if (g.player.carry === it) g.player.carry = null;
          for (let k = 0; k < 2; k++) spawnThing(g, "coin", it.x, it.y, rand(-80, 80), rand(-120, -40));
          burst(g, it.x, it.y, 12, "#bef264", 120);
          text(g, it.x, it.y - 14, "Neutralized!", "#d9f99d", 13);
          g.play("digest");
        }
      }
    }
  }
  // item-item and player-item collisions
  const free = items.filter((i) => !i.dead && (i.state === "free" || i.state === "carried"));
  for (let a = 0; a < free.length; a++) {
    const A = free[a];
    for (let b = a + 1; b < free.length; b++) {
      const B = free[b];
      if (A.cat === "coin" || B.cat === "coin") continue;
      separate(A, B, A.r * 0.92, B.r * 0.92, A.state === "carried" ? 50 : A.mass, B.state === "carried" ? 50 : B.mass, 0.2);
    }
    if (A.state !== "carried" && A.cat !== "coin") {
      const hit = separate(p, A, p.r, A.r * 0.92, 3 + u.fins * 0.6, A.mass, 0.35);
      if (hit > 60) { A.sq = Math.min(1, hit / 300); pokeJelly(p.jelly, Math.min(2, hit / 120), Math.atan2(A.y - p.y, A.x - p.x)); }
    }
  }
  g.items = items.filter((i) => !i.dead);
}

function tickFuse(g, it, dt) {
  if (it.cat !== "poison") return;
  it.fuse -= dt;
  if (it.fuse <= 0) {
    if (g.player.carry === it) g.player.carry = null;
    burstPoison(g, it, "fuse");
  }
}

function finishSpit(g, it) {
  const v = it.spit.v;
  it.dead = true;
  v.open = 1.3;
  g.play("spit");
  g.wobble = Math.min(1.4, g.wobble + 0.4);
  burst(g, v.x, v.y, 10, "#fda4af", 140);
  g.out.spits.push({ id: it.id, t: 0, side: v.side });
  setMood(g, "burp", 0.5);
  g.day.spat++; g.save.stats.spat++;
  if (g.save.stats.spat >= 25) award(g, "spit25");
  if (it.cat === "food") { g.happy = Math.max(0, g.happy - 1); text(g, v.x - v.side * 40, v.y - 20, "Wasteful!", "#fecaca", 13); }
  else if (it.cat === "poison") { text(g, v.x - v.side * 50, v.y - 20, "Ptooey!", "#d9f99d", 16); g.happy = Math.min(100, g.happy + 1); say(g, pickStr(["Ptoo!", "Phew!", "Patooie!"])); }
  else text(g, v.x - v.side * 50, v.y - 20, "Ptoo!", "#fff", 14);
}

function stepMonsters(g, dt) {
  const p = g.player, geo = g.geo;
  const pSpeed = Math.hypot(p.vx, p.vy);
  for (const m of g.monsters) {
    m.spawnT = Math.max(0, m.spawnT - dt);
    m.bite = Math.max(0, m.bite - dt);
    m.chew = Math.max(0, m.chew - dt * 2);
    const d = MONSTERS[m.kind];
    if (m.stun > 0) {
      m.stun -= dt;
      m.vx *= Math.exp(-dt * 2); m.vy *= Math.exp(-dt * 2); m.vy += 30 * dt;
    } else if (m.kind === "bug") {
      m.timer -= dt;
      if (m.state === "drift") {
        const dx = p.x - m.x, dy = p.y - m.y, dd = Math.hypot(dx, dy) || 1;
        const want = dd > 160 ? 1 : -0.4;
        m.vx += ((dx / dd) * d.speed * want - m.vx) * dt * 1.5 + Math.cos(g.t * 2 + m.seed) * 20 * dt;
        m.vy += ((dy / dd) * d.speed * want - m.vy) * dt * 1.5 + Math.sin(g.t * 1.7 + m.seed) * 20 * dt;
        m.dir = Math.atan2(dy, dx);
        m.charge = 0;
        if (m.timer <= 0 && m.spawnT <= 0) { m.state = "aim"; m.timer = 0.85; g.play("charge", 0.2); }
      } else if (m.state === "aim") {
        m.charge = 1 - m.timer / 0.85;
        m.vx *= Math.exp(-dt * 6); m.vy *= Math.exp(-dt * 6);
        m.dir = Math.atan2(p.y - m.y, p.x - m.x);
        if (m.timer <= 0) { m.state = "dash"; m.timer = 0.75; m.vx = Math.cos(m.dir) * 330; m.vy = Math.sin(m.dir) * 330; }
      } else if (m.state === "dash") {
        m.charge = 1;
        if (m.timer <= 0) { m.state = "drift"; m.timer = rand(2.2, 3.8); m.charge = 0; }
      }
    } else {
      // worms and splotches go for food, otherwise wander
      let target = null, bd = 1e9;
      for (const it of g.items) {
        if (it.cat !== "food" || it.state !== "free") continue;
        const dd = Math.hypot(it.x - m.x, it.y - m.y);
        if (dd < bd) { bd = dd; target = it; }
      }
      let ax, ay;
      if (target) { ax = target.x - m.x; ay = target.y - m.y; }
      else { m.wander += rand(-2, 2) * dt; ax = Math.cos(m.wander); ay = Math.sin(m.wander); }
      const al = Math.hypot(ax, ay) || 1;
      const sp = d.speed * (m.small ? 1.4 : 1);
      m.vx += ((ax / al) * sp - m.vx) * dt * 2;
      m.vy += ((ay / al) * sp - m.vy) * dt * 2;
      const da = Math.atan2(m.vy, m.vx) - m.dir;
      m.dir += Math.atan2(Math.sin(da), Math.cos(da)) * Math.min(1, dt * 5);
      if (target && bd < m.r + target.r) {
        target.state = "eaten"; target.eat = 0; target.eater = m;
        m.chew = 1;
        g.happy = Math.max(0, g.happy - 2);
        text(g, target.x, target.y - 14, "Stolen!", "#fca5a5", 13);
        g.play("chomp", 0.2);
        if (!m.small) m.r = Math.min(MONSTERS[m.kind].r * 1.35, m.r + 1);
      }
    }
    m.x += m.vx * dt; m.y += m.vy * dt;
    const hit = collideWalls(g, m, m.r);
    if (m.state === "dash" && hit > 150) {
      m.state = "drift"; m.stun = 2.5; m.charge = 0; m.timer = rand(2, 3);
      g.play("bonk"); g.shake = Math.max(g.shake, 5); g.wobble = Math.min(1.4, g.wobble + 0.3);
      text(g, m.x, m.y - m.r - 6, "Dizzy!", "#fef08a", 14);
    }
    // stay out of the acid
    const fy = geo.floorY - m.r - 6;
    if (m.y > fy) { m.vy -= (m.y - fy) * 20 * dt; if (m.y > geo.acidY && m.x > geo.poolL && m.x < geo.poolR) { m.dead = true; burst(g, m.x, m.y, 20, "#bef264", 150); text(g, m.x, m.y - 20, "Melted!", "#d9f99d", 14); g.play("sizzle"); } }
  }
  // monsters bump each other
  for (let a = 0; a < g.monsters.length; a++) for (let b = a + 1; b < g.monsters.length; b++) separate(g.monsters[a], g.monsters[b], g.monsters[a].r, g.monsters[b].r, 1, 1, 0.5);
  // vs player
  for (const m of [...g.monsters]) {
    if (m.dead) continue;
    const dx = m.x - p.x, dy = m.y - p.y, dd = Math.hypot(dx, dy);
    if (dd > p.r + m.r || dd < 0.01) continue;
    const nx = dx / dd, ny = dy / dd;
    if (m.stun > 0) { slurpMonster(g, m); continue; }
    const into = p.vx * nx + p.vy * ny;
    const dashing = m.state === "dash";
    if (!dashing && (into > 120 || pSpeed > 165) && m.spawnT <= 0) {
      // rammed!
      if (m.kind === "splotch" && !m.small) {
        g.monsters.splice(g.monsters.indexOf(m), 1);
        for (const s of [-1, 1]) {
          const c = spawnMonster(g, "splotch", m.x + -ny * s * 12, m.y + nx * s * 12, true);
          c.vx = nx * 160 + -ny * s * 140; c.vy = ny * 160 + nx * s * 140; c.spawnT = 0.4;
        }
        burst(g, m.x, m.y, 14, "#fdba74", 160);
        text(g, m.x, m.y - m.r, "Split!", "#fed7aa", 14);
        g.play("split");
      } else {
        m.stun = 5; m.state = "drift"; m.charge = 0;
        m.vx = nx * 240; m.vy = ny * 240;
        text(g, m.x, m.y - m.r - 8, "Stunned!", "#fef08a", 14);
        g.play("bonk");
      }
      p.vx -= nx * 120; p.vy -= ny * 120;
      pokeJelly(p.jelly, 2.5, Math.atan2(ny, nx));
      g.shake = Math.max(g.shake, 4);
      burst(g, p.x + nx * p.r, p.y + ny * p.r, 8, "#fff", 140, { kind: "star", r: 4 });
    } else if (m.bite <= 0) {
      const dmg = dashing ? 6 : 3;
      m.bite = 1.2; m.chew = 1;
      g.health -= dmg; g.happy = Math.max(0, g.happy - 1);
      p.vx = -nx * 280; p.vy = -ny * 280; p.hurt = 0.6;
      if (dashing) { m.state = "drift"; m.timer = rand(2, 3); m.vx *= -0.3; m.vy *= -0.3; }
      if (p.carry) release(g, false);
      g.shake = Math.max(g.shake, dashing ? 12 : 8); g.flash = Math.max(g.flash, 0.35);
      pokeJelly(p.jelly, 3, Math.atan2(ny, nx));
      text(g, p.x, p.y - p.r - 10, `Ouch! -${dmg}`, "#fca5a5", 15);
      g.play("bite");
      setMood(g, "hurt", 0.8);
    } else separate(p, m, p.r, m.r, 2, 1.5, 0.5);
  }
  g.monsters = g.monsters.filter((m) => !m.dead);
}

function stepCells(g, dt) {
  const p = g.player, lvl = g.save.upgrades.immune;
  for (const c of g.cells) {
    c.cd = Math.max(0, c.cd - dt);
    let target = null, bd = 420;
    if (c.cd <= 0) for (const m of g.monsters) { if (m.stun > 0) continue; const d = Math.hypot(m.x - c.x, m.y - c.y); if (d < bd) { bd = d; target = m; } }
    let tx, ty, sp;
    if (target) { tx = target.x; ty = target.y; sp = 120 + 25 * lvl; }
    else { c.a += dt * 1.2; tx = p.x + Math.cos(c.a) * 48; ty = p.y + Math.sin(c.a) * 40 - 10; sp = 160; }
    const dx = tx - c.x, dy = ty - c.y, d = Math.hypot(dx, dy) || 1;
    const want = Math.min(sp, d * 4);
    c.vx += ((dx / d) * want - c.vx) * Math.min(1, dt * 4);
    c.vy += ((dy / d) * want - c.vy) * Math.min(1, dt * 4);
    c.x += c.vx * dt; c.y += c.vy * dt;
    collideWalls(g, c, c.r);
    if (c.y > g.geo.floorY - c.r) c.y = g.geo.floorY - c.r;
    jiggle(c.jelly, c.vx, c.vy, c.r, dt);
    if (target && d < c.r + target.r) {
      target.stun = 3.5; target.state = "drift"; target.charge = 0;
      target.vx = (dx / d) * 160; target.vy = (dy / d) * 160;
      c.cd = 2.2 - lvl * 0.3; c.vx = -c.vx; c.vy = -c.vy;
      pokeJelly(c.jelly, 2);
      text(g, target.x, target.y - target.r - 6, "Zap!", "#e0f2fe", 13);
      burst(g, target.x, target.y, 8, "#e0f2fe", 120, { kind: "star", r: 3 });
      g.play("bonk", 0.15);
    }
  }
}

function stepFx(g, dt) {
  const geo = g.geo;
  for (const q of g.parts) {
    q.t += dt;
    q.vy += q.grav * dt;
    q.vx *= Math.exp(-dt * 2); q.vy *= Math.exp(-dt * (q.kind === "smoke" ? 1 : 2) * 0.5);
    q.x += q.vx * dt; q.y += q.vy * dt;
  }
  g.parts = g.parts.filter((q) => q.t < q.life);
  for (const q of g.texts) { q.t += dt; q.y -= 26 * dt; }
  g.texts = g.texts.filter((q) => q.t < q.life);
  if (Math.random() < dt * 4) g.bubbles.push({ x: rand(geo.poolL + 8, geo.poolR - 8), y: geo.poolBottom - 4, r: rand(1.5, 4), vy: -rand(20, 50), life: 0 });
  for (const b of g.bubbles) {
    b.life += dt; b.y += b.vy * dt; b.x += Math.sin(b.life * 5 + b.r) * 8 * dt;
    if (!b.big && b.y < geo.acidY) { b.dead = true; part(g, b.x, geo.acidY, { kind: "ring", r: b.r * 1.6, life: 0.3, color: "#ecfccb" }); }
    if (b.big && b.y < WALL + 40) { b.dead = true; part(g, b.x, b.y, { kind: "ring", r: b.r * 1.6, life: 0.3, color: "#fff" }); }
  }
  g.bubbles = g.bubbles.filter((b) => !b.dead);
}

// ------------------------------------------------------------- tutorial
export const TIPS = [
  "Bellow is hungry! Tap a snack in the window (or press 1 / 2) to feed it.",
  "Food fell into the stomach! Swim to it ({move}) and push it into the green acid pool.",
  "Nice! {grab} picks things up so you can carry them. Try it on something.",
  "Bellow ate something spiky! Carry the poison to the SPIT VALVE on the left wall and let go.",
  "A parasite! Swim into it FAST to stun it, then touch it to slurp it for coins.",
  "You've got it! Keep Bellow fed, happy and healthy until sundown.",
];
function setTip(g, n) { g.tut = n; g.tutT = 0; emit(g, "tip", n); }
function stepTutorial(g, dt) {
  if (g.tut < 0) return;
  g.tutT += dt;
  const s = g.tut;
  if (s === 0 && g.day.snacks.length > 0) setTip(g, 1);
  else if (s === 1 && g.day.digested > 0) setTip(g, 2);
  else if (s === 2 && (g.grabbedOnce || g.tutT > 14)) { setTip(g, 3); if (g.menu.state !== "eat") { g.menu.state = "cool"; g.menu.timer = 0.8; } }
  else if (s === 3 && g.day.spat > 0) {
    setTip(g, 4);
    spawnMonster(g, "worm", g.W / 2, WALL + 30); g.eso = 1; g.play("gulp"); g.wobble = 1;
  } else if (s === 3 && g.tutT > 3 && !g.items.some((i) => i.cat === "poison") && g.menu.state === "cool" && g.drops.length === 0 && g.day.bursts > 0) {
    // it burst before they managed it: give them another go
    g.menu.timer = Math.min(g.menu.timer, 1);
  } else if (s === 4 && g.day.monsters > 0) setTip(g, 5);
  else if (s === 4 && g.monsters.length === 0 && g.tutT > 2) spawnMonster(g, "worm", g.W / 2, WALL + 30);
  else if (s === 5 && g.tutT > 6) { g.tut = -1; g.save.tutorialDone = true; emit(g, "tip", -1); emit(g, "save"); }
}

// ------------------------------------------------------------ day end
export function finishDay(g) {
  const s = g.save, d = g.day;
  const avgHunger = d.hungerN ? d.hungerSum / d.hungerN : g.hunger;
  const failed = g.over && g.over.reason === "health";
  const score = avgHunger * 0.35 + g.happy * 0.35 + g.health * 0.3;
  const grade = failed ? "F" : score >= 78 ? "A" : score >= 64 ? "B" : score >= 50 ? "C" : score >= 36 ? "D" : "F";
  const bonus = failed ? 0 : Math.round(g.happy / 8 + (grade === "A" ? 10 : grade === "B" ? 5 : 0));
  const earned = d.coins + bonus;
  s.coins += earned;
  s.stats.coinsTotal += earned;
  s.stats.days++;
  if (!s.stats.bestGrade || grade < s.stats.bestGrade) s.stats.bestGrade = grade;
  if (!failed && g.health >= 99.5 && d.minHealth >= 99.5) award(g, "irongut");
  if (grade === "A") award(g, "gradeA");
  if (s.stats.coinsTotal >= 300) award(g, "rich");
  s.day++;
  return {
    day: s.day - 1, grade, failed, avgHunger: Math.round(avgHunger), happy: Math.round(g.happy), health: Math.round(g.health),
    snacks: d.snacks.length, digested: d.digested, spat: d.spat, monsters: d.monsters,
    coins: d.coins, bonus, growth: Math.round(d.growth), evolve: s.pendingEvolve > 0,
  };
}

export function applyEvolution(save) {
  if (save.pendingEvolve <= 0) return null;
  const from = save.stage;
  save.stage = Math.min(STAGES.length - 1, save.stage + 1);
  save.pendingEvolve = 0;
  // catch up if it grew more than one stage
  while (STAGES[save.stage + 1] && save.growth >= STAGES[save.stage + 1].growth) save.stage++;
  for (let i = 1; i <= save.stage; i++) save.ach["evo" + i] = save.ach["evo" + i] || Date.now();
  return { from, to: save.stage };
}

export function buyUpgrade(save, id) {
  const up = UPGRADES.find((u) => u.id === id);
  const lvl = save.upgrades[id] || 0;
  if (!up || lvl >= up.costs.length) return false;
  const cost = up.costs[lvl];
  if (save.coins < cost) return false;
  save.coins -= cost;
  save.upgrades[id] = lvl + 1;
  if (lvl + 1 >= up.costs.length) save.ach.maxed = save.ach.maxed || Date.now();
  return true;
}
