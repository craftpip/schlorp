// Pure game simulation for Schlorp: The Taste Lab. No DOM here, so the rooms
// can be played through by a script in Node to prove they are solvable.
import { ROOMS } from "./levels.js";

export const T = 32;
export const PW = 24;
export const PH = 22;
export const DT = 1 / 120;
const G = 2000;
const MAXFALL = 950;
const RUN = 225;
const JUMP = 620;
const SODA_JUMP = 900;
const SALT_JUMP = 400;

export const FLAVOURS = {
  chili: { name: "Chili", color: "#e8442c", glow: "#ff7a3d", power: "Melts ice on touch. Stove-proof." },
  honey: { name: "Honey", color: "#f0a91c", glow: "#ffd25e", power: "Cling to walls and ceilings." },
  soda: { name: "Soda", color: "#5fc7e8", glow: "#b6f0ff", power: "Huge fizzy jumps." },
  ice: { name: "Ice Cube", color: "#9fd8ff", glow: "#e6f7ff", power: "Freezes water where you step." },
  salt: { name: "Salt Rock", color: "#e9c9c4", glow: "#fff1ee", power: "Heavy: sink, press plates, shove crates." },
};
export const FLAVOUR_KEYS = ["chili", "honey", "soda", "ice", "salt"];
const CH_FLAVOUR = { c: "chili", h: "honey", s: "soda", i: "ice", n: "salt" };

export const COMBOS = [
  { id: "rocket", a: "chili", b: "soda", name: "Rocket Dash", desc: "Press {act} to blast forward. Smashes through crates.", hint: "Something hot and something fizzy..." },
  { id: "frost", a: "honey", b: "ice", name: "Frost Grip", desc: "Sticky AND cold: cling to and climb ice walls.", hint: "Something sticky and something cold..." },
  { id: "pound", a: "salt", b: "soda", name: "Ground Pound", desc: "In the air press {down} to slam. The shockwave smashes crates and presses plates.", hint: "Something heavy and something fizzy..." },
  { id: "steam", a: "chili", b: "ice", name: "Steam Cloud", desc: "Press {act} to puff into steam and float upward.", hint: "Something hot and something cold..." },
];

const SOLID = new Set(["#", "I", "C", "S", "<", ">", "A", "B", "1", "2", "f"]);
const CLING = new Set(["#", "C", "<", ">", "A", "B", "1", "2"]);
export const isSolid = (ch) => SOLID.has(ch);
const fl = Math.floor;

export function tile(g, c, r) {
  if (c < 0 || c >= g.w || r < 0) return "#";
  if (r >= g.h) return ".";
  return g.tiles[r * g.w + c];
}
function setTile(g, c, r, ch) {
  g.tiles[r * g.w + c] = ch;
  g.tileVer++;
}
const has = (p, f) => p.belly.some((b) => b.type === f);

export function powers(p) {
  const chili = has(p, "chili"), honey = has(p, "honey"), soda = has(p, "soda"), ice = has(p, "ice"), salt = has(p, "salt");
  return {
    chili, honey, soda, ice, salt,
    rocket: chili && soda, frost: honey && ice, pound: salt && soda, steam: chili && ice,
  };
}

export function loadRoom(index, discovered = []) {
  const def = ROOMS[index];
  const h = def.map.length;
  const w = Math.max(...def.map.map((r) => r.length));
  const tiles = new Array(w * h).fill(".");
  const g = {
    index, def, w, h, tiles, tileVer: 0,
    items: [], goo: [], signs: [], exit: null, spawn: null,
    t: 0, time: 0, events: [], won: false, winT: 0, dead: false, deadT: 0, needReset: false,
    melt: new Map(), latched: new Set(), doorAnims: [], crateBits: [], frozeAt: new Map(),
    discovered: new Set(discovered), fullWarnT: 0, gooTaken: 0,
  };
  let signN = 0;
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      let ch = def.map[r][c] || ".";
      const cx = c * T + T / 2, cy = r * T + T / 2;
      if (ch === "P") { g.spawn = { x: cx, y: (r + 1) * T - PH / 2 }; ch = "."; }
      else if (ch === "E") { g.exit = { c, r, x: cx, y: (r + 1) * T }; ch = "."; }
      else if (ch === "o") { g.goo.push({ x: cx, y: cy, taken: false, ph: Math.random() * 6 }); ch = "."; }
      else if (ch === "?") { g.signs.push({ x: cx, y: (r + 1) * T, text: def.signs[signN++] || "" }); ch = "."; }
      else if (CH_FLAVOUR[ch]) {
        g.items.push({ type: CH_FLAVOUR[ch], x: cx, y: cy, hx: cx, hy: cy, vx: 0, vy: 0, dyn: false, block: false, cool: 0, ph: Math.random() * 6 });
        ch = ".";
      }
      if (ch === "." && def.map[r][c] !== ".") {
        // items and goo placed inside a pool sit in water, not an air pocket
        const raw = (cc, rr) => (def.map[rr] && def.map[rr][cc]) || "#";
        const wet = [raw(c - 1, r), raw(c + 1, r), raw(c, r - 1), raw(c, r + 1)].filter((x) => x === "~").length;
        if (wet >= 2) ch = "~";
      }
      tiles[r * w + c] = ch;
    }
  }
  g.p = newPlayer(g.spawn.x, g.spawn.y);
  return g;
}

function newPlayer(x, y) {
  return {
    x, y, vx: 0, vy: 0, face: 1, onGround: true, coyote: 0, jumpBuf: 0, cut: true, cling: 0,
    belly: [], dashT: 0, dashUsed: false, steamT: 0, steamUsed: false, pound: false, water: 0,
    dropT: 0, shoveT: 0, lockT: 0, landV: 0, headHit: false,
  };
}

function ev(g, type, x, y, extra) {
  g.events.push({ type, x, y, ...extra });
}

// Move an axis-aligned box (centre x,y; size w,h) and collide with the grid.
function moveX(g, b, w, h, dx) {
  if (!dx) return null;
  b.x += dx;
  const top = b.y - h / 2 + 0.01, bot = b.y + h / 2 - 0.01;
  const r0 = fl(top / T), r1 = fl(bot / T);
  const c = dx > 0 ? fl((b.x + w / 2) / T) : fl((b.x - w / 2) / T);
  let hits = null;
  for (let r = r0; r <= r1; r++) {
    const ch = tile(g, c, r);
    if (SOLID.has(ch)) (hits || (hits = [])).push({ c, r, ch });
  }
  if (hits) b.x = dx > 0 ? c * T - w / 2 - 0.001 : (c + 1) * T + w / 2 + 0.001;
  return hits;
}
function moveY(g, b, w, h, dy, oneWay) {
  if (!dy) return null;
  const prevBot = b.y + h / 2;
  b.y += dy;
  const l = b.x - w / 2 + 0.01, rr = b.x + w / 2 - 0.01;
  const c0 = fl(l / T), c1 = fl(rr / T);
  const r = dy > 0 ? fl((b.y + h / 2) / T) : fl((b.y - h / 2) / T);
  let hits = null;
  for (let c = c0; c <= c1; c++) {
    const ch = tile(g, c, r);
    if (SOLID.has(ch) || (dy > 0 && oneWay && ch === "=" && prevBot <= r * T + 0.5)) (hits || (hits = [])).push({ c, r, ch });
  }
  if (hits) b.y = dy > 0 ? r * T - h / 2 - 0.001 : (r + 1) * T + h / 2 + 0.001;
  return hits;
}

function wallSide(g, p, dir, frost) {
  const x = dir > 0 ? p.x + PW / 2 + 1 : p.x - PW / 2 - 1;
  const c = fl(x / T);
  const r0 = fl((p.y - PH / 2 + 3) / T), r1 = fl((p.y + PH / 2 - 3) / T);
  for (let r = r0; r <= r1; r++) {
    const ch = tile(g, c, r);
    if (CLING.has(ch) || (frost && (ch === "I" || ch === "f"))) return true;
  }
  return false;
}
function ceilingAbove(g, p, frost) {
  const r = fl((p.y - PH / 2 - 1) / T);
  for (let c = fl((p.x - PW / 2 + 2) / T); c <= fl((p.x + PW / 2 - 2) / T); c++) {
    const ch = tile(g, c, r);
    if (CLING.has(ch) || (frost && (ch === "I" || ch === "f"))) return true;
  }
  return false;
}
function feetTiles(g, p) {
  const r = fl((p.y + PH / 2 + 2) / T);
  const out = [];
  for (let c = fl((p.x - PW / 2 + 1) / T); c <= fl((p.x + PW / 2 - 1) / T); c++) out.push({ c, r, ch: tile(g, c, r) });
  return out;
}

function breakCrate(g, c, r) {
  if (tile(g, c, r) !== "C") return;
  let rr = r;
  while (tile(g, c, rr) === "C") {
    setTile(g, c, rr, ".");
    g.crateBits.push({ c, r: rr, t: g.t });
    ev(g, "crate", c * T + T / 2, rr * T + T / 2);
    rr--;
  }
}

function latch(g, ch) {
  if (g.latched.has(ch)) return;
  g.latched.add(ch);
  const door = ch === "1" ? "A" : "B";
  let sx = 0, sy = 0, n = 0;
  for (let r = 0; r < g.h; r++)
    for (let c = 0; c < g.w; c++)
      if (tile(g, c, r) === door) {
        setTile(g, c, r, ".");
        g.doorAnims.push({ c, r, t: g.t, ch: door });
        sx += c * T + T / 2; sy += r * T + T / 2; n++;
      }
  const pl = findTile(g, ch);
  if (pl) ev(g, "plate", pl.c * T + T / 2, pl.r * T);
  if (n) ev(g, "door", sx / n, sy / n);
}
function findTile(g, ch) {
  for (let r = 0; r < g.h; r++) for (let c = 0; c < g.w; c++) if (tile(g, c, r) === ch) return { c, r };
  return null;
}

function die(g, why) {
  if (g.dead || g.won) return;
  g.dead = true;
  g.deadT = 1.0;
  g.deadWhy = why;
  ev(g, "die", g.p.x, g.p.y, { why });
}

function checkCombos(g) {
  const pw = powers(g.p);
  for (const cb of COMBOS) {
    if (pw[cb.id] && !g.discovered.has(cb.id)) {
      g.discovered.add(cb.id);
      ev(g, "combo", g.p.x, g.p.y, { id: cb.id });
    }
  }
}

function spit(g) {
  const p = g.p;
  if (!p.belly.length) { ev(g, "spitEmpty", p.x, p.y); return; }
  const b = p.belly.pop();
  const it = {
    type: b.type, x: p.x - p.face * 4, y: p.y - 6, hx: b.hx, hy: b.hy,
    vx: -p.face * 150, vy: -300, dyn: true, block: true, cool: 0.4, ph: Math.random() * 6,
  };
  // keep it out of walls
  if (isSolid(tile(g, fl(it.x / T), fl(it.y / T)))) it.x = p.x;
  g.items.push(it);
  if (b.type === "honey" && p.cling) p.cling = 0;
  if (b.type === "salt") p.pound = false;
  ev(g, "spit", it.x, it.y, { flavour: b.type });
}

export function step(g, inp) {
  const dt = DT;
  const p = g.p;
  g.t += dt;
  g.fullWarnT -= dt;
  if (g.won) { g.winT += dt; return; }
  if (g.dead) { g.deadT -= dt; if (g.deadT <= 0) g.needReset = true; return; }
  g.time += dt;

  let pw = powers(p);
  p.coyote -= dt; p.jumpBuf -= dt; p.dropT -= dt; p.lockT -= dt;
  if (inp.jumpP) { p.jumpBuf = 0.13; p.bufUp = !!inp.jumpUpOnly; }
  if (p.onGround) p.coyote = 0.1;

  // water state
  const wc = tile(g, fl(p.x / T), fl(p.y / T)) === "~";
  const wb = tile(g, fl(p.x / T), fl((p.y + PH / 2 - 3) / T)) === "~";
  const water = wc ? 2 : wb ? 1 : 0;
  if (water && !p.water && p.vy > 120) {
    const r = fl((p.y + PH / 2 - 3) / T);
    ev(g, "splash", p.x, r * T, { power: Math.min(1, p.vy / 700) });
    if (p.pound) p.pound = false;
  }
  p.water = water;

  if (inp.spitP) { spit(g); pw = powers(p); }

  const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);

  // combo actions
  if (inp.actP && !water) {
    if (pw.steam && inp.up && !p.steamUsed) startSteam(g);
    else if (pw.rocket && !p.dashUsed && p.dashT <= 0) {
      if (dir) p.face = dir;
      p.dashT = 0.22; p.dashUsed = true; p.cling = 0; p.pound = false; p.steamT = 0;
      ev(g, "dash", p.x, p.y, { dir: p.face });
    } else if (pw.steam && !p.steamUsed) startSteam(g);
    else if (pw.pound && !p.onGround && !p.cling) startPound(g);
  }
  if (inp.downP && pw.pound && !p.onGround && !p.cling && !p.pound && !water) startPound(g);

  // drop through shelves
  if (inp.downP && p.onGround && feetTiles(g, p).every((t) => t.ch === "=" || t.ch === ".")) p.dropT = 0.22;

  // horizontal
  if (dir && !(p.cling === 1 || p.cling === -1) && p.lockT <= 0 && p.dashT <= 0) p.face = dir;
  let maxS = RUN * (pw.salt && !pw.soda ? 0.74 : 1);
  if (water) maxS *= pw.salt ? 0.6 : 0.62;
  if (p.cling === 2) maxS *= 0.7;
  if (p.steamT > 0) maxS *= 0.8;
  const under = p.onGround ? feetTiles(g, p) : [];
  const onIce = under.some((t) => t.ch === "I" || t.ch === "f");
  if (p.dashT > 0) p.vx = p.face * 720;
  else if (p.pound) p.vx = 0;
  else if (p.cling === 1 || p.cling === -1) p.vx = 0;
  else if (p.lockT > 0) { /* wall jump keeps its push */ }
  else {
    const target = dir * maxS;
    let acc;
    if (dir) acc = p.onGround ? (onIce ? 900 : 2600) : 1700;
    else acc = p.onGround ? (onIce ? 450 : 2800) : 700;
    if (p.vx < target) p.vx = Math.min(target, p.vx + acc * dt);
    else if (p.vx > target) p.vx = Math.max(target, p.vx - acc * dt);
  }

  // jumping
  if (p.jumpBuf > 0 && p.dashT <= 0 && !p.pound) {
    const jv = pw.soda && pw.salt ? JUMP : pw.soda ? SODA_JUMP : pw.salt ? SALT_JUMP : JUMP;
    const nearSurface = tile(g, fl(p.x / T), fl((p.y - 14) / T)) !== "~";
    if ((p.cling === 1 || p.cling === -1) && p.bufUp && dir !== -p.cling) {
      p.jumpBuf = 0; // Up while clinging climbs instead of leaping off
    } else if (p.cling === 1 || p.cling === -1) {
      p.vy = -jv * 0.9; p.vx = -p.cling * 250; p.face = -p.cling; p.lockT = 0.16;
      p.cling = 0; p.jumpBuf = 0; p.cut = false;
      ev(g, "jump", p.x, p.y + PH / 2, { wall: true, soda: pw.soda });
    } else if (p.cling === 2) {
      p.cling = 0; p.vy = 60; p.jumpBuf = 0;
    } else if ((p.onGround || p.coyote > 0) && !water) {
      p.vy = -jv; p.onGround = false; p.coyote = 0; p.jumpBuf = 0; p.cut = false;
      ev(g, "jump", p.x, p.y + PH / 2, { soda: pw.soda, salt: pw.salt && !pw.soda });
    } else if (water && !pw.salt && nearSurface) {
      p.vy = -jv * 0.84; p.jumpBuf = 0; p.cut = false;
      ev(g, "jump", p.x, p.y + PH / 2, { swim: true, soda: pw.soda });
    }
  }
  if (!inp.jump && p.vy < 0 && !p.cut) { p.vy *= 0.5; p.cut = true; }

  // vertical forces
  if (p.dashT > 0) { p.vy = 0; p.dashT -= dt; if (p.dashT <= 0) p.vx = p.face * RUN; }
  else if (p.cling === 1 || p.cling === -1) p.vy = inp.up ? -150 : inp.down ? 150 : 0;
  else if (p.cling === 2) p.vy = 0;
  else if (p.pound) p.vy = 1150;
  else if (p.steamT > 0) {
    p.steamT -= dt;
    p.vy += (-180 - p.vy) * Math.min(1, 7 * dt);
    if (inp.downP) p.steamT = 0;
  } else if (water && !pw.salt) {
    if (water === 2) p.vy -= 1500 * dt;
    else p.vy += G * 0.6 * dt;
    p.vy *= 1 - 3.2 * dt;
  } else if (water && pw.salt) {
    p.vy = Math.min(170, p.vy + 900 * dt);
    p.vy *= 1 - 1.5 * dt;
  } else {
    p.vy = Math.min(MAXFALL, p.vy + G * dt);
  }

  // ice freezes water before we move into it
  if (pw.ice) freeze(g, p);

  // conveyor carry
  let carry = 0;
  if (p.onGround) {
    const mid = tile(g, fl(p.x / T), fl((p.y + PH / 2 + 2) / T));
    if (mid === "<") carry = -95; else if (mid === ">") carry = 95;
  }

  const wasGround = p.onGround;
  const preVy = p.vy;
  const hx = moveX(g, p, PW, PH, (p.vx + carry) * dt);
  const hy = moveY(g, p, PW, PH, p.vy * dt, p.dropT <= 0);
  let landed = false;
  p.headHit = false;
  if (hy) {
    if (preVy > 0) {
      landed = true;
      // heavy landings and pounds crack crates
      const crates = hy.filter((t) => t.ch === "C");
      if (crates.length && (p.pound || (pw.salt && preVy > 200))) {
        crates.forEach((t) => breakCrate(g, t.c, t.r));
        if (p.pound) landed = false; // keep slamming down
      }
      if (landed) p.vy = 0;
    } else {
      p.vy = 0; p.headHit = true;
      if (p.steamT > 0) p.steamT = Math.min(p.steamT, 0.15);
    }
  }
  p.onGround = landed;
  if (landed && !wasGround) {
    p.landV = preVy;
    if (p.pound) shockwave(g, p);
    else if (preVy > 260) ev(g, "land", p.x, p.y + PH / 2, { power: Math.min(1, preVy / 900), salt: pw.salt });
  }
  if (p.onGround || p.cling) { p.dashUsed = false; p.steamUsed = false; p.steamT = 0; }

  // horizontal hits: dash smashes crates, salt shoves them
  if (hx) {
    const crate = hx.find((t) => t.ch === "C");
    if (p.dashT > 0) {
      if (crate) hx.filter((t) => t.ch === "C").forEach((t) => breakCrate(g, t.c, t.r));
      else { p.dashT = 0; p.vx = 0; ev(g, "bonk", p.x + p.face * PW / 2, p.y); }
    } else if (crate && pw.salt && p.onGround && dir) {
      p.shoveT += dt;
      if (p.shoveT > 0.28) { breakCrate(g, crate.c, crate.r); p.shoveT = 0; }
    } else p.shoveT = 0;
    if (!crate || p.dashT <= 0) p.vx = p.dashT > 0 ? p.vx : 0;
  } else p.shoveT = 0;

  // honey cling
  const frost = pw.frost;
  if (p.cling === 1 || p.cling === -1) {
    if (!pw.honey || landed) p.cling = 0;
    else if (!wallSide(g, p, p.cling, frost)) {
      if (inp.up || preVy < 0) { p.y -= 5; p.vy = -380; p.vx = p.cling * 170; p.lockT = 0.22; ev(g, "pop", p.x, p.y); }
      p.cling = 0;
    } else if (dir === -p.cling) { p.cling = 0; p.vx = dir * 120; }
  } else if (p.cling === 2) {
    if (!pw.honey || !ceilingAbove(g, p, frost) || inp.downP || landed) p.cling = 0;
  }
  if (!p.cling && pw.honey && !p.onGround && !p.pound && p.dashT <= 0 && !water) {
    if (dir && p.lockT <= 0 && wallSide(g, p, dir, frost)) {
      p.cling = dir; p.vx = 0; p.vy = 0; p.steamT = 0;
      ev(g, "stick", p.x + dir * PW / 2, p.y);
    } else if (p.headHit && inp.up && ceilingAbove(g, p, frost)) {
      p.cling = 2; p.vy = 0; p.steamT = 0;
      ev(g, "stick", p.x, p.y - PH / 2);
    }
  }

  // chili melts ice
  if (pw.chili) melt(g, p);

  // plates
  if (p.onGround && pw.salt) for (const t of feetTiles(g, p)) if (t.ch === "1" || t.ch === "2") latch(g, t.ch);

  // hazards
  const pl = p.x - PW / 2, pr = p.x + PW / 2, pt = p.y - PH / 2, pb = p.y + PH / 2;
  for (let r = fl(pt / T); r <= fl(pb / T); r++)
    for (let c = fl(pl / T); c <= fl(pr / T); c++)
      if (tile(g, c, r) === "^") {
        if (pr > c * T + 5 && pl < c * T + T - 5 && pb > r * T + 13) die(g, "spike");
      }
  if (p.onGround && !pw.chili && feetTiles(g, p).some((t) => t.ch === "S")) die(g, "burn");
  if (pt > g.h * T + 40) die(g, "fall");
  if (g.dead) return;

  updateItems(g, p);

  // goo
  for (const d of g.goo) {
    if (!d.taken && Math.abs(d.x - p.x) < PW / 2 + 8 && Math.abs(d.y - p.y) < PH / 2 + 8) {
      d.taken = true; g.gooTaken++;
      ev(g, "goo", d.x, d.y, { n: g.gooTaken });
    }
  }

  // exit jar
  const e = g.exit;
  if (Math.abs(e.x - p.x) < 14 && pb > e.y - T + 6 && pt < e.y) {
    g.won = true; g.winT = 0;
    g.result = { time: g.time, goo: g.gooTaken, gooTotal: g.goo.length };
    ev(g, "win", e.x, e.y);
  }
}

function startSteam(g) {
  const p = g.p;
  p.steamT = 1.3; p.steamUsed = true; p.cling = 0; p.pound = false; p.dashT = 0;
  if (p.vy > 0) p.vy *= 0.3;
  ev(g, "steam", p.x, p.y);
}
function startPound(g) {
  const p = g.p;
  p.pound = true; p.vy = 1150; p.vx = 0; p.dashT = 0; p.steamT = 0;
  ev(g, "poundStart", p.x, p.y);
}

function shockwave(g, p) {
  p.pound = false;
  const fx = p.x, fy = p.y + PH / 2;
  for (let r = 0; r < g.h; r++)
    for (let c = 0; c < g.w; c++) {
      const ch = tile(g, c, r);
      if (ch !== "C" && ch !== "1" && ch !== "2") continue;
      const d = Math.hypot(c * T + T / 2 - fx, r * T + T / 2 - fy);
      if (ch === "C" && d < 3.3 * T) breakCrate(g, c, r);
      else if ((ch === "1" || ch === "2") && d < 4.2 * T) latch(g, ch);
    }
  ev(g, "pound", fx, fy);
  p.vy = -280;
  p.onGround = false;
}

function freeze(g, p) {
  const x0 = p.x - PW / 2 - 10, x1 = p.x + PW / 2 + 10, y0 = p.y - PH / 2 - 4, y1 = p.y + PH / 2 + 14;
  for (let r = fl(y0 / T); r <= fl(y1 / T); r++)
    for (let c = fl(x0 / T); c <= fl(x1 / T); c++) {
      if (tile(g, c, r) !== "~" || tile(g, c, r - 1) === "~") continue;
      const tx = c * T, ty = r * T;
      const overlap = p.x + PW / 2 > tx - 1 && p.x - PW / 2 < tx + T + 1 && p.y + PH / 2 > ty + 1 && p.y - PH / 2 < ty + T;
      if (overlap && p.y + PH / 2 > ty + 1) continue;
      setTile(g, c, r, "f");
      g.frozeAt.set(r * g.w + c, g.t);
      ev(g, "freeze", tx + T / 2, ty);
    }
}

function melt(g, p) {
  const x0 = p.x - PW / 2 - 3, x1 = p.x + PW / 2 + 3, y0 = p.y - PH / 2 - 3, y1 = p.y + PH / 2 + 3;
  for (let r = fl(y0 / T); r <= fl(y1 / T); r++)
    for (let c = fl(x0 / T); c <= fl(x1 / T); c++) {
      if (tile(g, c, r) !== "I") continue;
      const k = r * g.w + c;
      const v = (g.melt.get(k) || 0) + DT;
      if (v >= 0.24) {
        g.melt.delete(k);
        setTile(g, c, r, ".");
        ev(g, "melt", c * T + T / 2, r * T + T / 2);
      } else {
        g.melt.set(k, v);
        if (Math.random() < 0.15) ev(g, "sizzle", c * T + T / 2, r * T + T / 2);
      }
    }
}

const IW = 18;
function updateItems(g, p) {
  const dt = DT;
  for (const it of g.items) {
    it.ph += dt;
    if (it.cool > 0) it.cool -= dt;
    if (it.block && (Math.abs(it.x - p.x) > 30 || Math.abs(it.y - p.y) > 30)) it.block = false;
    if (it.dyn) {
      const inW = tile(g, fl(it.x / T), fl(it.y / T)) === "~";
      if (inW && it.type !== "salt") { it.vy -= 1300 * dt; it.vy *= 1 - 4 * dt; it.vx *= 1 - 3 * dt; }
      else if (inW) { it.vy = Math.min(120, it.vy + 900 * dt); it.vx *= 1 - 3 * dt; }
      else it.vy = Math.min(MAXFALL, it.vy + G * dt);
      const hx = moveX(g, it, IW, IW, it.vx * dt);
      if (hx) it.vx *= -0.3;
      const hy = moveY(g, it, IW, IW, it.vy * dt, true);
      if (hy) {
        if (it.vy > 0) {
          it.vx *= 0.6;
          it.vy = Math.abs(it.vy) > 200 ? -it.vy * 0.25 : 0;
          const ch = tile(g, fl(it.x / T), fl((it.y + IW / 2 + 2) / T));
          if (ch === "<") it.x += -95 * dt; else if (ch === ">") it.x += 95 * dt;
        } else it.vy = 0;
      }
      if (it.y > g.h * T + 60) { it.dyn = false; it.x = it.hx; it.y = it.hy; it.vx = it.vy = 0; ev(g, "respawn", it.x, it.y); }
    }
    if (!it.block && it.cool <= 0 && !it.gone && Math.abs(it.x - p.x) < PW / 2 + 10 && Math.abs(it.y - p.y) < PH / 2 + 10) {
      if (p.belly.length < 3) {
        it.gone = true;
        p.belly.push({ type: it.type, hx: it.hx, hy: it.hy });
        ev(g, "slurp", it.x, it.y, { flavour: it.type });
        checkCombos(g);
      } else if (g.fullWarnT <= 0) {
        g.fullWarnT = 1.2;
        ev(g, "full", it.x, it.y);
      }
    }
  }
  if (g.items.some((i) => i.gone)) g.items = g.items.filter((i) => !i.gone);
}

export function stars(roomIndex, result) {
  const par = ROOMS[roomIndex].par;
  return {
    done: true,
    allGoo: result.goo >= result.gooTotal,
    fast: result.time <= par,
  };
}
