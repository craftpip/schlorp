// Slurp Echo — deterministic rules engine. Pure functions, no DOM, so the
// same code drives the game, the timeline forecast and the offline solver.
//
// One tick: every actor acts in order (oldest echo first, the live blob last).
// An actor either waits or tries to step one tile. Echoes replay the *inputs*
// of an earlier loop, so a step the live blob was refused (a membrane, a gel
// pit) can still succeed for its echo. After acting, an actor standing on a
// pipe is carried along it. Then goo is slurped, plates/levers set the colour
// channels, steam vents fire, and the exit is checked.

export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up right down left
export const WAIT = 4;

export const T = {
  VOID: 0, WALL: 1, FLOOR: 2, EXIT: 3, PLATE: 4, DOOR: 5, BRIDGE: 6, LEVER: 7,
  PIT: 8, GEL: 9, FLOW: 10, VENT: 11, MEMB: 12,
};

// Actor states
export const ALIVE = 0, DEAD = 1, SUNK = 2;

const CHAR = {
  "#": [T.WALL], " ": [T.VOID], ".": [T.FLOOR], S: [T.FLOOR], E: [T.EXIT], o: [T.FLOOR], "*": [T.FLOOR],
  "@": [T.PLATE, 0], a: [T.PLATE, 0], b: [T.PLATE, 1], c: [T.PLATE, 2],
  A: [T.DOOR, 0], B: [T.DOOR, 1], C: [T.DOOR, 2],
  X: [T.DOOR, 0, 1], Y: [T.DOOR, 1, 1], Z: [T.DOOR, 2, 1],
  1: [T.BRIDGE, 0], 2: [T.BRIDGE, 1], 3: [T.BRIDGE, 2],
  l: [T.LEVER, 0], m: [T.LEVER, 1], n: [T.LEVER, 2],
  _: [T.PIT], "~": [T.GEL],
  "^": [T.FLOW, 0], ">": [T.FLOW, 1], v: [T.FLOW, 2], "<": [T.FLOW, 3],
  "%": [T.VENT, 0], "&": [T.VENT, 1],
  H: [T.MEMB],
};

export function parseLevel(def) {
  const rows = def.map;
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const n = w * h;
  const tile = new Uint8Array(n);
  const ch = new Int8Array(n).fill(-1);
  const inv = new Uint8Array(n);
  const gooBit = new Int8Array(n).fill(-1);
  const goo = [];
  const crates = [];
  let start = -1, exit = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = rows[y][x] ?? " ";
      const spec = CHAR[c];
      if (!spec) throw new Error(`level ${def.id}: unknown tile '${c}'`);
      const i = y * w + x;
      tile[i] = spec[0];
      if (spec[1] != null) ch[i] = spec[1];
      if (spec[2]) inv[i] = 1;
      if (c === "S") start = i;
      if (c === "E") exit = i;
      if (c === "o") { gooBit[i] = goo.length; goo.push(i); }
      if (c === "*" || c === "@") crates.push(i);
    }
  }
  if (start < 0 || exit < 0) throw new Error(`level ${def.id}: needs S and E`);
  const vent = def.vent || { period: 4, on: 2 };
  return {
    def, w, h, n, tile, ch, inv, gooBit, goo, crates, start, exit,
    allGoo: (1 << goo.length) - 1,
    loops: def.loops, maxTicks: def.ticks, vent,
  };
}

export function ventActive(L, i, t) {
  const P = L.vent.period, on = L.vent.on;
  const phase = L.ch[i] ? Math.floor(P / 2) : 0;
  return ((t + phase) % P) < on;
}

export function step1(L, i, d) {
  const x = (i % L.w) + DIRS[d][0], y = Math.floor(i / L.w) + DIRS[d][1];
  if (x < 0 || y < 0 || x >= L.w || y >= L.h) return -1;
  return y * L.w + x;
}

function channelMask(L, pos, st, crates, lev) {
  let m = lev;
  for (let k = 0; k < pos.length; k++) if (st[k] === ALIVE && L.tile[pos[k]] === T.PLATE) m |= 1 << L.ch[pos[k]];
  for (const c of crates) if (L.tile[c] === T.PLATE) m |= 1 << L.ch[c];
  return m;
}

export function initWorld(L, nActors) {
  const pos = new Array(nActors).fill(L.start);
  const st = new Array(nActors).fill(ALIVE);
  const crates = L.crates.slice();
  return { t: 0, pos, st, crates, filled: [], lev: 0, goo: 0, ch: channelMask(L, pos, st, crates, 0), won: false };
}

// Is a door / bridge open at the start of this tick (the world W)?
export function isOpenAt(L, W, i) {
  let on = ((W.ch >> L.ch[i]) & 1) ^ L.inv[i];
  if (on) return true;
  for (let k = 0; k < W.pos.length; k++) if (W.st[k] === ALIVE && W.pos[k] === i) return true;
  return W.crates.includes(i);
}

const isLiveIdx = (W, k) => k === W.pos.length - 1;

// inputs[k]: 0..3 move, 4 or null = wait. The last actor is the live blob.
// `events` (optional array) receives what happened, for sound and effects.
export function step(L, W, inputs, events) {
  const t = W.t;
  const pos = W.pos.slice(), st = W.st.slice();
  let crates = W.crates.slice(), filled = W.filled.slice(), lev = W.lev;
  const isFilled = (i) => filled.includes(i);
  const actorAt = (i) => { for (let k = 0; k < pos.length; k++) if (st[k] === ALIVE && pos[k] === i) return true; return false; };

  // can actor k (echo or live) enter tile q this tick?
  const canEnter = (q, echo) => {
    switch (L.tile[q]) {
      case T.VOID: case T.WALL: return false;
      case T.FLOOR: case T.EXIT: case T.PLATE: case T.LEVER: case T.FLOW: return true;
      case T.DOOR: return isOpenAt(L, W, q);
      case T.BRIDGE: return isFilled(q) || isOpenAt(L, W, q);
      case T.PIT: return isFilled(q);
      case T.GEL: return isFilled(q) || echo;
      case T.VENT: return !ventActive(L, q, t + 1);
      case T.MEMB: return echo;
    }
    return false;
  };
  // where can a crate go: 1 = slides there, 2 = drops in and fills it, 0 = no
  const crateTo = (r) => {
    if (r < 0 || crates.includes(r) || actorAt(r) || L.gooBit[r] >= 0) return 0;
    switch (L.tile[r]) {
      case T.FLOOR: case T.PLATE: return 1;
      case T.DOOR: return isOpenAt(L, W, r) ? 1 : 0;
      case T.BRIDGE: return isFilled(r) || isOpenAt(L, W, r) ? 1 : 2;
      case T.PIT: case T.GEL: return isFilled(r) ? 1 : 2;
    }
    return 0;
  };
  const enter = (k, q, echo, d, how) => {
    const from = pos[k];
    pos[k] = q;
    if (events) events.push({ type: how, k, from, to: q, d });
    if (L.tile[q] === T.LEVER) {
      lev ^= 1 << L.ch[q];
      if (events) events.push({ type: "lever", k, at: q, on: !!((lev >> L.ch[q]) & 1) });
    }
    if (L.tile[q] === T.GEL && !isFilled(q) && echo) {
      st[k] = SUNK;
      filled.push(q);
      if (events) events.push({ type: "sink", k, at: q });
    }
  };

  for (let k = 0; k < pos.length; k++) {
    if (st[k] !== ALIVE) continue;
    const echo = !isLiveIdx(W, k);
    const d = inputs[k];
    if (d != null && d !== WAIT) {
      const q = step1(L, pos[k], d);
      if (q < 0) { if (events) events.push({ type: "bump", k, d, at: pos[k] }); }
      else if (crates.includes(q)) {
        const r = step1(L, q, d);
        const how = r < 0 || L.tile[q] === T.VOID ? 0 : crateTo(r);
        if (how && canEnter(q, echo)) {
          crates = crates.filter((c) => c !== q);
          if (how === 1) crates.push(r);
          else filled.push(r);
          if (events) events.push({ type: how === 1 ? "push" : "cratefill", k, from: q, to: r, d });
          enter(k, q, echo, d, "move");
        } else if (events) events.push({ type: "bump", k, d, at: pos[k], crate: true });
      } else if (canEnter(q, echo)) enter(k, q, echo, d, "move");
      else if (events) events.push({ type: "bump", k, d, at: pos[k], tile: L.tile[q], to: q });
    }
    // pipes carry whoever stands on them
    let guard = 0;
    while (st[k] === ALIVE && L.tile[pos[k]] === T.FLOW && guard++ < 24) {
      const fd = L.ch[pos[k]];
      const q = step1(L, pos[k], fd);
      if (q < 0 || crates.includes(q) || !canEnter(q, echo)) break;
      enter(k, q, echo, fd, "slide");
    }
  }

  let goo = W.goo;
  for (let k = 0; k < pos.length; k++) {
    if (st[k] !== ALIVE) continue;
    const b = L.gooBit[pos[k]];
    if (b >= 0 && !((goo >> b) & 1)) {
      goo |= 1 << b;
      if (events) events.push({ type: "slurp", k, at: pos[k] });
    }
  }
  crates.sort((a, b) => a - b);
  filled.sort((a, b) => a - b);
  const ch = channelMask(L, pos, st, crates, lev);
  if (events && ch !== W.ch) events.push({ type: "channel", before: W.ch, after: ch });
  const t2 = t + 1;
  for (let k = 0; k < pos.length; k++) {
    if (st[k] === ALIVE && L.tile[pos[k]] === T.VENT && ventActive(L, pos[k], t2)) {
      st[k] = DEAD;
      if (events) events.push({ type: "scald", k, at: pos[k] });
    }
  }
  const li = pos.length - 1;
  const won = st[li] === ALIVE && pos[li] === L.exit && goo === L.allGoo;
  return { t: t2, pos, st, crates, filled, lev, goo, ch, won };
}

export function worldKey(W) {
  let s = "";
  for (let k = 0; k < W.pos.length; k++) s += (W.st[k] === ALIVE ? W.pos[k] : W.st[k] === DEAD ? "d" : "s" + W.pos[k]) + ",";
  return s + "|" + W.crates.join(",") + "|" + W.filled.join(",") + "|" + W.lev + "|" + W.goo;
}

// Replay a whole loop: tapes are earlier loops (oldest first), cur is the live tape.
// Returns the world after every tick (index 0 = start) and the events of each tick.
export function simulateLoop(L, tapes, cur, extraTicks = 0) {
  const n = tapes.length + 1;
  let W = initWorld(L, n);
  const worlds = [W];
  const evs = [[]];
  const total = cur.length + extraTicks;
  for (let t = 0; t < total && t < L.maxTicks; t++) {
    const inputs = tapes.map((tp) => (t < tp.length ? tp[t] : null));
    inputs.push(t < cur.length ? cur[t] : WAIT);
    const e = [];
    W = step(L, W, inputs, e);
    worlds.push(W);
    evs.push(e);
    if (W.won && t >= cur.length - 1) break;
  }
  return { worlds, evs };
}
