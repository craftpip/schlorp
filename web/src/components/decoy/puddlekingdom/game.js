// Game rules on top of the liquid world: puddlings and their houses, tools
// and budget, goals, stars, undo. No DOM in here so it can be tested in Node.
import { World } from "./sim.js";
import { buildTerrain, T, MAX_H } from "./terrain.js";
import { rng, puddlingName, clamp } from "./noise.js";

export const TOOLS = {
  hand: { name: "Hand", cost: 0, desc: "Look around. Tap a puddling to meet it, tap a gate or reservoir to open or close it. Drag to move the view." },
  dig: { name: "Dig", cost: 1, desc: "Lower the ground. Drag to carve a channel, hold to dig deeper. Grey rock can't be dug." },
  raise: { name: "Raise", cost: 1, desc: "Pile up earth. Build dams and walls to hold liquid back." },
  pipe: { name: "Pipe", cost: 4, perLen: 0.5, max: 14, link: true, desc: "Drag from one end to the other. Liquid runs underground from the higher surface to the lower one, even under rock." },
  pump: { name: "Pump", cost: 12, perLen: 0.5, max: 10, link: true, desc: "Drag from the intake (in liquid) to the outlet. It pushes liquid steadily, even uphill." },
  straw: { name: "Straw", cost: 4, desc: "A drinking post. Puddlings up to 8 tiles away can sip from it when its foot stands in clean water." },
  filter: { name: "Filter", cost: 8, desc: "Cleans muddy water flowing past it into fresh water." },
  gate: { name: "Gate", cost: 5, desc: "A sluice gate. Closed it holds liquid back. Tap it (with the Hand) to open or close." },
  sponge: { name: "Sponge", cost: 10, desc: "A sponge tower soaks up floods around it, then slowly dries out." },
  // sandbox only
  spring: { name: "Spring", cost: 0, desc: "A bubbling spring of fresh water." },
  hive: { name: "Hive", cost: 0, desc: "A beehive that drips honey." },
  mud: { name: "Mud spring", cost: 0, desc: "A spring of muddy water." },
  vent: { name: "Lava vent", cost: 0, desc: "A vent that oozes lava." },
  cloud: { name: "Rain", cost: 0, desc: "Summon a rain cloud for a while." },
  house: { name: "House", cost: 0, desc: "Build a puddling house (two puddlings)." },
  erase: { name: "Erase", cost: 0, desc: "Remove a building, source or house." },
};
export const SANDBOX_TOOLS = ["hand", "dig", "raise", "pipe", "pump", "straw", "filter", "gate", "sponge", "spring", "hive", "mud", "vent", "cloud", "house", "erase"];

const SOURCE_LIQ = { sink: "water", spring: "water", hive: "honey", mud: "mud", vent: "lava", reservoir: "water" };
const HUES = [196, 330, 280, 160, 24, 48, 250, 350, 120, 12];
const REACH = 5.5, STRAW_REACH = 8, FOOD_REACH = 6.5;

export function linkCost(tool, len) {
  const t = TOOLS[tool];
  return t.cost + Math.ceil(len * t.perLen);
}

export class Game {
  constructor(level, opts = {}) {
    this.lv = level;
    this.W = level.W; this.H = level.H;
    const W = this.W, H = this.H;
    const map = opts.map;
    const terr = map ? { g: Float32Array.from(map.g), t: Uint8Array.from(map.t) } : buildTerrain(level);
    this.g0 = Float32Array.from(terr.g);
    this.world = new World(W, H, terr.g, terr.t);
    const w = this.world;
    if (level.sea) w.setSea(level.sea.level);
    if (level.evap != null) w.evap = level.evap;
    this.r = rng((level.seed || 7) * 977 + 3);
    this.occ = new Int32Array(W * H).fill(-1);
    this.things = []; // structures, sources and houses share ids for occupancy
    this.sandbox = !!level.sandbox;
    this.coins = level.budget ?? Infinity;
    this.spent = 0;
    this.t = 0;
    this.state = "play";
    this.failReason = "";
    this.undoStack = [];
    this.events = [];
    this.houses = [];
    this.puds = [];
    this.lost = 0;
    this.everFlooded = false;
    this.maxHappy = 0;
    this.stroke = null;
    this.needs = level.needs || { thirst: true };
    this.dayLength = level.dayLength || 210;
    this.lanterns = (level.lanterns || []).map(([x, y]) => ({ x, y, lit: 0 }));
    this.jar = level.jar ? { x: level.jar.x, y: level.jar.y, amount: 0, glow: 0 } : null;
    this.gauge = level.gauge ? { ...level.gauge, acc: 0 } : null;
    this.bakery = null;
    this.bridgePath = null;
    this.nextId = 1;
    this.growTimer = 0;
    this.plotIdx = 0;
    this.happyAcc = 0;
    this.goals = (level.goals || []).map((g) => ({ ...g, acc: 0, done: false, prog: 0 }));
    this.lastHappyChime = 0;
    this.floodAlarm = 0;

    for (const s of map?.sources || level.sources || []) this.addSource(s.kind, s.x, s.y, s);
    for (const c of level.clouds || []) {
      w.clouds.push({ t0: c.t, t1: c.t + c.dur, x0: c.x0, y0: c.y0, x1: c.x1 ?? c.x0, y1: c.y1 ?? c.y0, r: c.r || 4, rate: c.rate || 0.08, active: false, k: 0, cx: c.x0, cy: c.y0 });
    }
    for (const h of map?.houses || level.houses || []) this.addHouse(h.x, h.y, h.n ?? 2, h.kind || "hut", true);
    for (const b of map?.built || level.built || []) {
      const s = this.addStruct(b.kind, b);
      if (s) s.prebuilt = true;
    }
    this.initialPuds = this.puds.length;
  }

  // ---------- creation ----------
  newThing(obj, cells) {
    obj.id = this.nextId++;
    obj.cells = cells;
    obj.born = this.t;
    for (const i of cells) this.occ[i] = obj.id;
    this.things.push(obj);
    return obj;
  }
  thingAt(i) {
    const id = this.occ[i];
    if (id < 0) return null;
    return this.things.find((o) => o.id === id && !o.gone) || null;
  }
  free(x, y) {
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return false;
    const i = y * this.W + x;
    return this.occ[i] < 0 && !this.world.sea[i];
  }
  removeThing(o) {
    o.gone = true;
    for (const i of o.cells) if (this.occ[i] === o.id) this.occ[i] = -1;
    if (o.sim) {
      o.sim.dead = true;
      const w = this.world;
      w.structs = w.structs.filter((s) => s !== o.sim);
      w.sources = w.sources.filter((s) => s !== o.sim);
      if (o.kind === "gate") w.blk[o.cells[0]] = 0;
    }
    if (o.kind === "house" || o.kind === "bakery") {
      this.houses = this.houses.filter((h) => h !== o);
      for (const p of this.puds) if (p.home === o) p.home = null;
    }
    this.things = this.things.filter((t) => t !== o);
  }

  addSource(kind, x, y, s = {}) {
    const i = y * this.W + x;
    const liquid = SOURCE_LIQ[kind] || "water";
    const def = { spring: 0.8, hive: 0.32, mud: 0.8, vent: 0.45, reservoir: 2.2 }[kind] || 0.8;
    const sim = { x, y, rate: s.rate ?? def, liquid, pulse: s.pulse || 0 };
    if (kind === "sink") { sim.drain = true; sim.rate = s.rate ?? 2.5; this.world.g[i] = Math.max(0, this.world.g[i] - 0.6); }
    if (kind === "reservoir") { sim.cap = s.cap ?? 60; sim.left = sim.cap; sim.open = !!s.open; }
    else if (s.cap) { sim.cap = s.cap; sim.left = s.cap; sim.open = true; }
    if (s.start) { sim.off = true; sim.startAt = s.start; }
    this.world.sources.push(sim);
    return this.newThing({ kind, x, y, sim, source: true }, [i]);
  }

  addStruct(kind, b) {
    const w = this.world, W = this.W;
    if (kind === "pipe" || kind === "pump") {
      const a = b.ay * W + b.ax, c = b.by * W + b.bx;
      const sim = { kind, a, b: c, flow: 0, rate: kind === "pump" ? b.rate ?? 0.9 : 0 };
      w.structs.push(sim);
      return this.newThing({ kind, ax: b.ax, ay: b.ay, bx: b.bx, by: b.by, x: b.ax, y: b.ay, sim }, [a, c]);
    }
    const i = b.y * W + b.x;
    const sim = { kind, x: b.x, y: b.y, work: 0, held: 0, cap: 26, soak: 0 };
    if (kind === "filter" || kind === "sponge") w.structs.push(sim);
    const o = this.newThing({ kind, x: b.x, y: b.y, sim: kind === "filter" || kind === "sponge" ? sim : null, open: !!b.open }, [i]);
    if (kind === "gate") { o.sim = { kind: "gate" }; w.blk[i] = o.open ? 0 : 3.2; }
    return o;
  }

  addHouse(x, y, n, kind = "hut", initial = false) {
    const i = y * this.W + x;
    const h = this.newThing({ kind: kind === "bakery" ? "bakery" : "house", x, y, flood: 0, hot: 0, alive: true, hue: HUES[(this.nextId * 3) % HUES.length], seed: this.r() }, [i]);
    if (kind === "bakery") this.bakery = h;
    this.houses.push(h);
    for (let k = 0; k < n; k++) this.addPud(h, initial);
    return h;
  }

  addPud(h, initial) {
    const r = this.r;
    const p = {
      id: this.nextId++, name: puddlingName(r), hue: HUES[Math.floor(r() * HUES.length)] + (r() * 16 - 8),
      x: h.x + 0.5 + (r() - 0.5) * 1.2, y: h.y + 0.9 + r() * 0.5, tx: 0, ty: 0,
      home: h, state: "idle", wait: r() * 2, thirst: initial ? 0.62 + r() * 0.25 : 0.9, hunger: initial ? 0.7 + r() * 0.2 : 0.9,
      happy: false, mood: "Happy", phase: r() * 10, size: 0.85 + r() * 0.3, face: 1, target: -1, born: this.t,
      wasHappy: true, alpha: 1, splash: 0,
    };
    p.tx = p.x; p.ty = p.y;
    this.puds.push(p);
    return p;
  }

  // ---------- tools ----------
  canPay(c) { return this.coins >= c; }
  pay(c) { this.coins -= c; this.spent += c; }

  toolAvailable(tool) {
    if (tool === "hand") return true;
    if (this.sandbox) return SANDBOX_TOOLS.includes(tool);
    return (this.lv.tools || []).includes(tool);
  }

  // A dab of the dig / raise brush at a cell.
  dab(tool, cx, cy) {
    const w = this.world, W = this.W;
    if (cx < 0 || cy < 0 || cx >= W || cy >= this.H) return false;
    const ci = cy * W + cx;
    if (w.t[ci] === T.ROCK) { this.events.push({ k: "rock", x: cx, y: cy }); return false; }
    if (!this.canPay(1)) { this.events.push({ k: "broke" }); return false; }
    const sgn = tool === "dig" ? -1 : 1;
    let changed = false;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const x = cx + ox, y = cy + oy;
      if (x < 0 || y < 0 || x >= W || y >= this.H) continue;
      const i = y * W + x;
      if (w.t[i] === T.ROCK || w.sea[i] && sgn < 0) continue;
      const th = this.thingAt(i);
      if (th && (th.kind === "house" || th.kind === "bakery" || th.source)) continue;
      const amt = ox === 0 && oy === 0 ? 0.3 : ox === 0 || oy === 0 ? 0.15 : 0.06;
      if (this.stroke && !this.stroke.cells.has(i)) this.stroke.cells.set(i, [w.g[i], w.t[i]]);
      const ng = clamp(w.g[i] + sgn * amt, 0, MAX_H);
      if (ng !== w.g[i]) changed = true;
      w.g[i] = ng;
      if (sgn > 0 && w.t[i] === T.SAND) w.t[i] = this.lv.soil === "ash" ? T.ASH : T.GRASS;
      if (sgn > 0 && w.sea[i] && ng >= w.seaLevel) w.d[i] = 0;
    }
    if (!changed) return false;
    this.pay(1);
    if (this.stroke) this.stroke.cost += 1;
    this.terrainDirty = this.terrainDirty || [];
    this.terrainDirty.push(cx, cy);
    this.events.push({ k: tool, x: cx, y: cy });
    return true;
  }

  beginStroke(tool) { this.stroke = { tool, cells: new Map(), cost: 0 }; }
  endStroke() {
    const s = this.stroke;
    this.stroke = null;
    if (s && s.cost > 0) this.undoStack.push({ kind: "terrain", cells: s.cells, cost: s.cost });
  }

  // Place a single-cell building (or a sandbox source/house).
  placeAt(tool, x, y) {
    const W = this.W;
    if (x < 0 || y < 0 || x >= W || y >= this.H) return null;
    const i = y * W + x;
    const existing = this.thingAt(i);
    if (tool === "erase") {
      if (existing) { this.removeThing(existing); this.events.push({ k: "erase", x, y }); }
      return null;
    }
    if (existing) {
      if (tool === "gate" && existing.kind === "gate") return this.toggle(existing);
      this.events.push({ k: "blocked", x, y });
      return null;
    }
    if (this.world.sea[i] && this.world.g[i] < this.world.seaLevel && tool !== "straw" && tool !== "sponge" && tool !== "filter") { this.events.push({ k: "blocked", x, y }); return null; }
    const cost = TOOLS[tool].cost;
    if (!this.canPay(cost)) { this.events.push({ k: "broke" }); return null; }
    let o;
    if (["spring", "hive", "mud", "vent"].includes(tool)) o = this.addSource(tool, x, y);
    else if (tool === "house") { o = this.addHouse(x, y, 2); this.events.push({ k: "grow", x, y }); }
    else if (tool === "cloud") {
      const w = this.world;
      w.clouds.push({ t0: w.time, t1: w.time + 25, x0: x + 0.5, y0: y + 0.5, x1: x + 0.5 + (this.r() - 0.5) * 8, y1: y + 0.5 + (this.r() - 0.5) * 6, r: 4.5, rate: 0.12, active: false, k: 0, cx: x, cy: y });
      this.events.push({ k: "thunder", x, y });
      return null;
    } else o = this.addStruct(tool, { x, y, open: false });
    this.pay(cost);
    this.undoStack.push({ kind: "thing", o, cost });
    this.events.push({ k: "build", x, y, tool });
    return o;
  }

  linkValid(tool, ax, ay, bx, by) {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1.5) return { ok: false, len, cost: linkCost(tool, len), why: "Too short" };
    if (len > TOOLS[tool].max) return { ok: false, len, cost: linkCost(tool, len), why: "Too long" };
    const cost = linkCost(tool, len);
    if (!this.free(ax, ay) || !this.free(bx, by)) {
      // pump intakes may sit in the sea
      const W = this.W;
      const okA = ax >= 0 && ay >= 0 && ax < W && ay < this.H && this.occ[ay * W + ax] < 0;
      const okB = bx >= 0 && by >= 0 && bx < W && by < this.H && this.occ[by * W + bx] < 0;
      if (!(okA && okB)) return { ok: false, len, cost, why: "Spot taken" };
    }
    if (!this.canPay(cost)) return { ok: false, len, cost, why: "Not enough coins" };
    return { ok: true, len, cost };
  }

  placeLink(tool, ax, ay, bx, by) {
    const v = this.linkValid(tool, ax, ay, bx, by);
    if (!v.ok) { this.events.push({ k: v.why === "Not enough coins" ? "broke" : "blocked", x: bx, y: by }); return null; }
    const o = this.addStruct(tool, { ax, ay, bx, by });
    this.pay(v.cost);
    this.undoStack.push({ kind: "thing", o, cost: v.cost });
    this.events.push({ k: "build", x: ax, y: ay, tool });
    this.events.push({ k: "build", x: bx, y: by, tool, quiet: true });
    return o;
  }

  toggle(o) {
    if (o.kind === "gate") {
      o.open = !o.open;
      this.world.blk[o.cells[0]] = o.open ? 0 : 3.2;
      this.events.push({ k: "toggle", x: o.x, y: o.y, open: o.open });
      return o;
    }
    if (o.kind === "reservoir") {
      if (o.sim.left <= 0) return o;
      o.sim.open = !o.sim.open;
      this.events.push({ k: "toggle", x: o.x, y: o.y, open: o.sim.open });
      return o;
    }
    return null;
  }

  // Hand tap: puddling first, then toggles.
  tapAt(fx, fy) {
    let best = null, bd = 0.9;
    for (const p of this.puds) {
      const d = Math.hypot(p.x - fx, p.y - 0.25 - fy);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) { best.wave = 1.2; this.events.push({ k: "boop", x: best.x, y: best.y }); return { pud: best }; }
    const x = Math.floor(fx), y = Math.floor(fy);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return null;
    for (let r = 0; r <= 1; r++) {
      for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) {
        const xx = x + ox, yy = y + oy;
        if (xx < 0 || yy < 0 || xx >= this.W || yy >= this.H) continue;
        const o = this.thingAt(yy * this.W + xx);
        if (o && (o.kind === "gate" || o.kind === "reservoir")) { this.toggle(o); return { thing: o }; }
      }
    }
    const o = this.thingAt(y * this.W + x);
    if (o) return { thing: o };
    return null;
  }

  undo() {
    const u = this.undoStack.pop();
    if (!u) return false;
    const w = this.world;
    if (u.kind === "terrain") {
      for (const [i, [g, t]] of u.cells) { w.g[i] = g; w.t[i] = t; }
      this.terrainDirty = "all";
    } else if (u.kind === "thing") {
      if (!u.o.gone) this.removeThing(u.o);
    }
    this.coins += u.cost; this.spent -= u.cost;
    this.events.push({ k: "undo" });
    return true;
  }

  // ---------- simulation ----------
  drinkable(i) {
    const w = this.world;
    return w.d[i] > 0.1 && w.fm[i] < 0.35 && w.fh[i] < 0.5 && w.fl[i] < 0.03 && w.fs[i] < 0.3;
  }
  isFood(i) {
    const w = this.world;
    return w.d[i] > 0.06 && w.fh[i] > 0.45 && w.fl[i] < 0.03;
  }

  // Nearest spot within reach of a house where `test` passes.
  nearest(h, R, test) {
    const W = this.W, H = this.H;
    let best = -1, bd = R * R;
    const r = Math.ceil(R);
    for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) {
      const x = h.x + ox, y = h.y + oy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const q = ox * ox + oy * oy;
      if (q > bd) continue;
      const i = y * W + x;
      if (test(i)) { bd = q; best = i; }
    }
    return best;
  }

  scanNeeds() {
    const w = this.world, W = this.W;
    const straws = this.things.filter((o) => o.kind === "straw");
    for (const s of straws) {
      s.wetCell = -1;
      let bd = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const x = s.x + ox, y = s.y + oy;
        if (x < 0 || y < 0 || x >= W || y >= this.H) continue;
        const i = y * W + x;
        if (this.drinkable(i) && w.d[i] > bd) { bd = w.d[i]; s.wetCell = i; }
      }
    }
    for (const h of this.houses) {
      const di = this.nearest(h, REACH, (i) => this.drinkable(i));
      h.drink = di >= 0 ? { i: di, x: (di % W) + 0.5, y: ((di / W) | 0) + 0.5 } : null;
      if (!h.drink) {
        let bs = null, bd = STRAW_REACH;
        for (const s of straws) {
          if (s.wetCell < 0) continue;
          const d = Math.hypot(s.x - h.x, s.y - h.y);
          if (d <= bd) { bd = d; bs = s; }
        }
        if (bs) h.drink = { i: bs.wetCell, x: bs.x + 0.5, y: bs.y + 0.5, straw: bs };
      }
      if (this.needs.hunger) {
        const fi = this.nearest(h, FOOD_REACH, (i) => this.isFood(i));
        h.food = fi >= 0 ? { i: fi, x: (fi % W) + 0.5, y: ((fi / W) | 0) + 0.5 } : null;
        if (!h.food && this.jar && this.jar.amount > 0.3 && Math.hypot(this.jar.x - h.x, this.jar.y - h.y) <= 12) h.food = { jar: true, x: this.jar.x + 0.5, y: this.jar.y + 0.5 };
      }
      const hi = h.y * W + h.x;
      let hot = false;
      for (let oy = -2; oy <= 2 && !hot; oy++) for (let ox = -2; ox <= 2; ox++) {
        const x = h.x + ox, y = h.y + oy;
        if (x < 0 || y < 0 || x >= W || y >= this.H) continue;
        const i = y * W + x;
        if (w.d[i] > 0.05 && w.fl[i] > 0.3) { hot = true; break; }
      }
      h.hot = hot;
      h.depth = w.d[hi];
    }
  }

  walkable(i) {
    const w = this.world;
    return w.d[i] < 0.12 || (w.d[i] < 0.3 && w.fl[i] < 0.02 && !w.sea[i]);
  }

  updateHouses(dt) {
    const w = this.world;
    for (const h of [...this.houses]) {
      const i = h.y * this.W + h.x;
      const dep = w.d[i];
      const lava = dep * w.fl[i];
      if (lava > 0.04) h.flood += dt * 3;
      else if (dep > 0.28) h.flood += dt * (dep > 0.6 ? 1.6 : 0.6);
      else h.flood = Math.max(0, h.flood - dt * 0.4);
      h.soggy = dep > 0.22;
      if (h.soggy) this.everFlooded = true;
      if (h.soggy && this.t - this.floodAlarm > 4) { this.floodAlarm = this.t; this.events.push({ k: "flood", x: h.x, y: h.y }); }
      if (h.flood > 4.5) {
        this.events.push({ k: lava > 0.04 ? "burnHouse" : "washAway", x: h.x, y: h.y, hue: h.hue, kind: h.kind });
        this.removeThing(h);
        this.lost++;
        for (const p of this.puds) if (!p.home && p.state !== "leave") { p.state = "leave"; p.mood = "Homeless"; }
      }
    }
  }

  updatePuds(dt) {
    const r = this.r, w = this.world, W = this.W;
    const needH = !!this.needs.hunger;
    for (const p of this.puds) {
      p.phase += dt;
      if (p.wave > 0) p.wave -= dt;
      const h = p.home;
      p.thirst = clamp(p.thirst - dt / 75, 0, 1);
      if (needH) p.hunger = clamp(p.hunger - dt / 100, 0, 1);
      if (p.state === "leave") {
        if (!p.exit) {
          const ex = p.x < W / 2 ? -1.5 : W + 1.5;
          p.exit = { x: ex, y: p.y };
        }
        p.tx = p.exit.x; p.ty = p.exit.y;
        p.alpha = clamp(Math.min(p.x + 1.5, W + 1.5 - p.x) / 2, 0, 1);
      } else if (h) {
        const flooded = h.soggy || h.flood > 0.5;
        if (flooded && p.state !== "flee") {
          // run to a dry spot nearby
          let best = null, bd = 99;
          for (let k = 0; k < 24; k++) {
            const a = r() * 6.283, d = 1.5 + r() * 3.5;
            const x = Math.floor(h.x + 0.5 + Math.cos(a) * d), y = Math.floor(h.y + 0.5 + Math.sin(a) * d);
            if (x < 0 || y < 0 || x >= W || y >= this.H) continue;
            const i = y * W + x;
            if (w.d[i] < 0.03 && d < bd) { bd = d; best = { x: x + 0.5, y: y + 0.6 }; }
          }
          if (best) { p.tx = best.x; p.ty = best.y; }
          p.state = "flee";
        } else if (!flooded && p.state === "flee") { p.state = "idle"; p.wait = 0.5; }
        if (p.state === "idle") {
          p.wait -= dt;
          if (p.wait <= 0) {
            if (p.thirst < 0.6 && h.drink) { p.state = "toDrink"; p.goal = h.drink; this.setStand(p, h.drink); }
            else if (needH && p.hunger < 0.6 && h.food) { p.state = "toEat"; p.goal = h.food; this.setStand(p, h.food); }
            else {
              const a = r() * 6.283, d = r() * 1.6;
              let tx = h.x + 0.5 + Math.cos(a) * d, ty = h.y + 0.9 + Math.sin(a) * d * 0.7;
              const i = clamp(Math.floor(ty), 0, this.H - 1) * W + clamp(Math.floor(tx), 0, W - 1);
              if (w.d[i] < 0.08) { p.tx = tx; p.ty = ty; }
              p.wait = 1.2 + r() * 2.5;
            }
          }
        } else if (p.state === "toDrink" || p.state === "toEat") {
          if (Math.hypot(p.tx - p.x, p.ty - p.y) < 0.08) p.state = p.state === "toDrink" ? "drink" : "eat";
        } else if (p.state === "drink") {
          const gi = p.goal?.i ?? -1;
          if (gi < 0 || !this.drinkable(gi) || p.thirst >= 0.99) { p.state = "idle"; p.wait = 0.4 + r(); }
          else {
            p.thirst = Math.min(1, p.thirst + dt * 0.45);
            w.takeLiquid(gi, dt * 0.01);
            if (r() < dt * 2.5) this.events.push({ k: "sip", x: p.goal.x, y: p.goal.y, quiet: true });
          }
        } else if (p.state === "eat") {
          const f = p.goal;
          if (!f || p.hunger >= 0.99) { p.state = "idle"; p.wait = 0.5 + r(); }
          else if (f.jar) {
            if (this.jar.amount <= 0.05) { p.state = "idle"; p.wait = 0.5; }
            else { p.hunger = Math.min(1, p.hunger + dt * 0.4); this.jar.eaten = (this.jar.eaten || 0) + dt * 0.02; }
          } else if (!this.isFood(f.i)) { p.state = "idle"; p.wait = 0.4; }
          else { p.hunger = Math.min(1, p.hunger + dt * 0.4); w.takeComponent(f.i, "fh", dt * 0.012); }
        }
      }
      // move
      const dx = p.tx - p.x, dy = p.ty - p.y, dist = Math.hypot(dx, dy);
      const sp = p.state === "flee" ? 2.6 : p.state === "leave" ? 1.6 : 1.7;
      if (dist > 0.02) {
        const m = Math.min(dist, sp * dt);
        p.x += (dx / dist) * m; p.y += (dy / dist) * m;
        p.moving = true;
        if (Math.abs(dx) > 0.05) p.face = dx > 0 ? 1 : -1;
      } else p.moving = false;
      const ci = clamp(Math.floor(p.y), 0, this.H - 1) * W + clamp(Math.floor(p.x), 0, W - 1);
      p.inLiquid = w.d[ci] > 0.08 ? w.d[ci] : 0;
      // mood
      let mood = "Happy";
      if (!h) mood = "Homeless";
      else if (h.soggy || h.flood > 0.5) mood = "Soggy";
      else if (h.hot) mood = "Too hot";
      else if (p.thirst < 0.3 || !h.drink) mood = "Thirsty";
      else if (needH && (p.hunger < 0.3 || !h.food)) mood = "Hungry";
      p.mood = mood;
      p.happy = mood === "Happy";
      if (p.happy && !p.wasHappy) {
        if (this.t - this.lastHappyChime > 0.6) { this.lastHappyChime = this.t; this.events.push({ k: "happy", x: p.x, y: p.y }); }
        p.cheer = 1.4;
      }
      if (!p.happy && p.wasHappy && this.t > 2) this.events.push({ k: "sad", x: p.x, y: p.y, quiet: true });
      p.wasHappy = p.happy;
      if (p.cheer > 0) p.cheer -= dt;
    }
    this.puds = this.puds.filter((p) => !(p.state === "leave" && (p.x < -1.2 || p.x > W + 1.2)));
  }

  setStand(p, spot) {
    const h = p.home;
    const hx = h.x + 0.5, hy = h.y + 0.7;
    const dx = spot.x - hx, dy = spot.y - hy, d = Math.hypot(dx, dy);
    const off = spot.straw ? 0.45 : 0.75;
    if (d < off + 0.1) { p.tx = hx + (this.r() - 0.5) * 0.4; p.ty = hy + 0.2; return; }
    const ang = Math.atan2(dy, dx) + (this.r() - 0.5) * 0.7;
    p.tx = spot.x - Math.cos(ang) * off; p.ty = spot.y - Math.sin(ang) * off;
  }

  grow(dt) {
    const gr = this.lv.grow;
    if (!gr) return;
    const live = this.puds.filter((p) => p.state !== "leave");
    const happy = live.filter((p) => p.happy).length;
    if (live.length && happy / live.length >= 0.8) this.growTimer += dt;
    else this.growTimer = Math.max(0, this.growTimer - dt * 0.5);
    if (this.growTimer >= gr.every && this.plotIdx < gr.plots.length) {
      this.growTimer = 0;
      while (this.plotIdx < gr.plots.length) {
        const [x, y] = gr.plots[this.plotIdx++];
        const i = y * this.W + x;
        if (this.occ[i] < 0 && this.world.d[i] < 0.05) {
          this.addHouse(x, y, gr.n || 1);
          this.events.push({ k: "grow", x, y });
          break;
        }
      }
    }
  }

  updateJar(dt) {
    const j = this.jar;
    if (!j) return;
    const w = this.world, W = this.W;
    let got = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const x = j.x + ox, y = j.y + oy;
      if (x < 0 || y < 0 || x >= W || y >= this.H) continue;
      const i = y * W + x;
      if (w.d[i] > 0.002 && w.fh[i] > 0.4) got += w.takeComponent(i, "fh", dt * 1.5);
    }
    if (j.eaten) { j.amount = Math.max(0, j.amount - j.eaten); j.eaten = 0; }
    j.amount += got;
    j.glow = j.glow * 0.95 + (got / dt) * 0.05;
    if (got > 0 && this.r() < dt * 3) this.events.push({ k: "glug", x: j.x, y: j.y, quiet: true });
  }

  bridgeCheck(gl) {
    const W = this.W, H = this.H, w = this.world;
    const start = gl.from[1] * W + gl.from[0], end = gl.to[1] * W + gl.to[0];
    const prev = new Int32Array(W * H).fill(-2);
    const q = [start];
    prev[start] = -1;
    const ok = (i) => {
      if (w.sea[i] && w.g[i] < w.seaLevel - 0.02) return false;
      const lava = w.d[i] * w.fl[i];
      if (lava > 0.12) return false;
      const wet = w.d[i] - lava;
      return wet < 0.1 || (wet < 0.25 && w.fs[i] < 0.5);
    };
    let found = false;
    for (let qi = 0; qi < q.length; qi++) {
      const i = q[qi];
      if (i === end) { found = true; break; }
      const x = i % W, y = (i / W) | 0;
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
      for (const n of nb) if (n >= 0 && prev[n] === -2 && ok(n)) { prev[n] = i; q.push(n); }
    }
    if (!found) return null;
    const path = [];
    for (let i = end; i !== -1; i = prev[i]) path.push(i);
    return path.reverse();
  }

  updateGoals(dt) {
    if (this.state !== "play") return;
    const live = this.puds.filter((p) => p.state !== "leave");
    const happy = live.filter((p) => p.happy).length;
    this.happyCount = happy;
    this.maxHappy = Math.max(this.maxHappy, happy);
    const w = this.world;
    for (const g of this.goals) {
      if (g.done) continue;
      if (g.type === "happy") {
        if (happy >= g.count) g.acc += dt; else g.acc = Math.max(0, g.acc - dt * 1.5);
        g.prog = clamp(g.acc / g.time, 0, 1);
        if (g.acc >= g.time) g.done = true;
      } else if (g.type === "fill") {
        const gi = this.gauge.y * this.W + this.gauge.x;
        const s = w.g[gi] + w.d[gi];
        const base = this.gauge.floor ?? this.g0[gi];
        g.level = s;
        g.fillProg = clamp((s - base) / (this.gauge.line - base), 0, 1);
        if (s >= this.gauge.line) g.acc += dt; else g.acc = Math.max(0, g.acc - dt * 2);
        g.prog = clamp(g.fillProg * 0.8 + (g.acc / (g.hold || 4)) * 0.2, 0, 1);
        if (g.acc >= (g.hold || 4)) g.done = true;
      } else if (g.type === "deliver") {
        g.prog = clamp(this.jar.amount / g.amount, 0, 1);
        if (this.jar.amount >= g.amount) g.done = true;
      } else if (g.type === "survive") {
        g.prog = clamp(this.t / g.time, 0, 1);
        if (this.t >= g.time) g.done = true;
      } else if (g.type === "bridge") {
        g.tick = (g.tick || 0) + dt;
        if (g.tick > 0.5) {
          g.tick = 0;
          this.bridgePath = this.bridgeCheck(g);
        }
        if (this.bridgePath) g.acc += dt; else g.acc = 0;
        g.prog = this.bridgePath ? 0.85 + 0.15 * clamp(g.acc / 2, 0, 1) : 0;
        if (g.acc >= 2) { g.done = true; this.events.push({ k: "bridge" }); }
      }
    }
    // failures
    const f = this.lv.fail || {};
    if (this.lost > (f.maxLost ?? 0) && this.lv.fail) return this.lose(this.lost === 1 ? "A house was lost." : "Too many houses were lost.");
    if (this.bakery && f.bakery && (this.bakery.gone || this.bakery.soggy && this.bakery.flood > 1.2)) return this.lose("The bakery got soaked!");
    if (f.timeLimit && this.t > f.timeLimit) return this.lose("The sun went down before you finished.");
    if (f.minPuds && live.length < f.minPuds) return this.lose("Too many puddlings left.");
    if (this.goals.length && this.goals.every((g) => g.done)) this.win();
  }

  win() {
    this.state = "won";
    const b = this.lv.bonus || {};
    let bonus = false;
    if (b.type === "time") bonus = this.t <= b.t;
    else if (b.type === "noFlood") bonus = !this.everFlooded;
    else if (b.type === "allHappy") bonus = this.puds.every((p) => p.happy || p.state === "leave") && this.lost === 0;
    else if (b.type === "noLost") bonus = this.lost === 0;
    else if (b.type === "jar") bonus = this.jar && this.jar.amount >= b.amount;
    else if (b.type === "grow") bonus = this.houses.length >= b.houses;
    this.stars = [true, this.spent <= this.lv.par, bonus];
    this.events.push({ k: "win" });
  }
  lose(reason) {
    this.state = "lost";
    this.failReason = reason;
    this.events.push({ k: "fail" });
  }

  tick(dt) {
    const w = this.world;
    this.t += dt;
    for (const s of w.sources) if (s.off && s.startAt != null && this.t >= s.startAt) { s.off = false; this.events.push({ k: "erupt", x: s.x, y: s.y }); }
    if (this.lv.sea?.tide) {
      const td = this.lv.sea.tide;
      const k = clamp((this.t - td.t0) / td.dur, 0, 1);
      const lvl = this.lv.sea.level + td.rise * (k * k * (3 - 2 * k));
      if (Math.abs(lvl - w.seaLevel) > 0.001) w.seaLevel = lvl;
    }
    w.step(dt / 2);
    w.step(dt / 2);
    for (const e of w.events) this.events.push(e);
    w.events.length = 0;
    this.scanTimer = (this.scanTimer || 0) - dt;
    if (this.scanTimer <= 0) { this.scanTimer = 0.5; this.scanNeeds(); }
    this.updateHouses(dt);
    this.updatePuds(dt);
    this.updateJar(dt);
    this.grow(dt);
    for (const l of this.lanterns) {
      const live = this.puds.filter((p) => p.state !== "leave");
      const frac = live.length ? live.filter((p) => p.happy).length / live.length : 0;
      const idx = this.lanterns.indexOf(l);
      const want = frac >= (idx + 1) / (this.lanterns.length + 0.5) ? 1 : 0;
      if (want && !l.lit) this.events.push({ k: "lantern", x: l.x, y: l.y });
      l.lit = want;
    }
    this.updateGoals(dt);
  }

  // Serialise the editable map (sandbox save).
  exportMap() {
    const w = this.world;
    return {
      W: this.W, H: this.H, g: Array.from(w.g, (v) => Math.round(v * 100) / 100), t: Array.from(w.t),
      sources: this.things.filter((o) => o.source).map((o) => ({ kind: o.kind, x: o.x, y: o.y })),
      houses: this.houses.map((h) => ({ x: h.x, y: h.y, n: 2 })),
      built: this.things.filter((o) => ["pipe", "pump", "straw", "filter", "gate", "sponge"].includes(o.kind)).map((o) => (o.kind === "pipe" || o.kind === "pump" ? { kind: o.kind, ax: o.ax, ay: o.ay, bx: o.bx, by: o.by } : { kind: o.kind, x: o.x, y: o.y, open: o.open })),
    };
  }
}
