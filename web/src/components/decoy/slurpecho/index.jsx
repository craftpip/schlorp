import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseLevel, simulateLoop, WAIT, T, ALIVE, DEAD } from "./engine.js";
import { LEVELS, DISTRICTS, TEACH } from "./levels.js";
import { PAR } from "./par.js";
import { computeView, buildBase, drawBoard, drawTimeline, makeAnim, spawn, ambientFx, drawBackdrop } from "./render.js";
import { ECHO, drawBlob, drawGooDrop, glow } from "./art.js";
import { createAudio } from "./audio.js";

// Slurp Echo: a turn-based time-loop puzzle. Each rewind leaves an echo that
// replays that loop's moves, in step with you, on every later loop.

const SETTINGS_KEY = "schlorp_echo_settings";
const PROGRESS_KEY = "schlorp_echo_progress";
const SPEEDS = [
  { id: "snappy", label: "Snappy", ms: 95 },
  { id: "normal", label: "Normal", ms: 150 },
  { id: "smooth", label: "Smooth", ms: 230 },
];

const loadJSON = (k, d) => {
  try {
    const v = JSON.parse(localStorage.getItem(k));
    return v && typeof v === "object" ? { ...d, ...v } : d;
  } catch {
    return d;
  }
};
const saveJSON = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ }
};

const totalStars = (prog) => Object.values(prog.levels || {}).reduce((a, r) => a + (r.stars || 0), 0);
function isUnlocked(prog, idx) {
  const lv = LEVELS[idx];
  const dist = DISTRICTS[lv.d];
  if (totalStars(prog) < dist.need) return false;
  const first = LEVELS.findIndex((l) => l.d === lv.d);
  if (idx === first) return lv.d === 0 || !!prog.levels[LEVELS[first - 1].id];
  return !!prog.levels[LEVELS[idx - 1].id];
}
const starsFor = (id, moves, loops) => {
  const p = PAR[id] || { moves, loops };
  return 1 + (loops <= p.loops ? 1 : 0) + (moves <= p.moves ? 1 : 0);
};
const KEYDIR = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };

// ---------- inline icons ----------
const Icon = ({ d, size = 18, fill = "none", sw = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((p, i) => <path key={i} d={p} />)}
  </svg>
);
const IC = {
  undo: ["M9 14L4 9l5-5", "M4 9h10.5a5.5 5.5 0 010 11H11"],
  rewind: ["M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8", "M3 3v5h5", "M12 8v4l3 2"],
  restart: ["M21 12a9 9 0 11-9-9c2.52 0 4.93 1 6.74 2.74L21 8", "M21 3v5h-5"],
  pause: ["M8 5v14", "M16 5v14"],
  back: ["M15 18l-6-6 6-6"],
  wait: ["M12 7v5l3 2", "M12 21a9 9 0 100-18 9 9 0 000 18z"],
  sound: ["M11 5L6 9H2v6h4l5 4V5z", "M15.5 8.5a5 5 0 010 7", "M19 5a10 10 0 010 14"],
  mute: ["M11 5L6 9H2v6h4l5 4V5z", "M22 9l-6 6", "M16 9l6 6"],
  music: ["M9 18V5l12-2v13", "M6 21a3 3 0 100-6 3 3 0 000 6z", "M18 19a3 3 0 100-6 3 3 0 000 6z"],
  lock: ["M7 11V7a5 5 0 0110 0v4", "M5 11h14v10H5z"],
  help: ["M9.1 9a3 3 0 015.8 1c0 2-3 3-3 3", "M12 17h.01", "M12 21a9 9 0 100-18 9 9 0 000 18z"],
  up: ["M12 19V5", "M5 12l7-7 7 7"],
  right: ["M5 12h14", "M12 5l7 7-7 7"],
  down: ["M12 5v14", "M19 12l-7 7-7-7"],
  left: ["M19 12H5", "M12 19l-7-7 7-7"],
  play: ["M7 4l13 8-13 8z"],
  grid: ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"],
  gear: ["M12 15a3 3 0 100-6 3 3 0 000 6z", "M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"],
};
const Star = ({ on, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" fill={on ? "#ffd166" : "rgba(255,255,255,0.08)"} stroke={on ? "#ffb703" : "rgba(160,190,230,0.35)"} strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);

const CSS = `
.se-root{font-family:ui-rounded,"SF Pro Rounded","Nunito",system-ui,-apple-system,"Segoe UI",sans-serif;color:#e9f6ff;user-select:none;-webkit-user-select:none;overflow:hidden;border-radius:12px;background:#070b18}
.se-root *{box-sizing:border-box}
.se-btn{appearance:none;border:1px solid rgba(130,190,255,.22);background:linear-gradient(180deg,rgba(40,64,110,.85),rgba(20,32,62,.9));color:#e9f6ff;border-radius:12px;padding:8px 12px;font:inherit;font-weight:700;font-size:14px;display:inline-flex;align-items:center;gap:7px;cursor:pointer;transition:transform .08s,filter .15s,box-shadow .15s;box-shadow:0 2px 0 rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.08)}
.se-btn:hover{filter:brightness(1.18)}
.se-btn:active{transform:translateY(1px) scale(.98)}
.se-btn:disabled{opacity:.4;cursor:default;filter:none}
.se-btn.big{font-size:19px;padding:13px 26px;border-radius:16px;min-width:220px;justify-content:center}
.se-btn.primary{background:linear-gradient(180deg,#5ef0a6,#22b979);color:#062418;border-color:rgba(190,255,220,.6);box-shadow:0 3px 0 #0f6b45,0 0 24px rgba(94,240,166,.35)}
.se-btn.ghost{background:rgba(10,18,36,.55)}
.se-btn.icon{padding:8px;border-radius:11px}
.se-kbd{font-size:10px;font-weight:800;opacity:.7;border:1px solid rgba(255,255,255,.25);border-radius:5px;padding:0 4px;line-height:15px}
.se-panel{background:linear-gradient(180deg,rgba(22,36,70,.96),rgba(10,17,36,.97));border:1px solid rgba(130,190,255,.22);border-radius:20px;box-shadow:0 20px 60px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.07)}
.se-fade{animation:seFade .25s ease-out}
@keyframes seFade{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
@keyframes sePop{0%{transform:scale(0) rotate(-30deg);opacity:0}70%{transform:scale(1.3) rotate(8deg);opacity:1}100%{transform:scale(1) rotate(0)}}
@keyframes sePulse{0%,100%{box-shadow:0 0 0 0 rgba(94,240,166,.55)}50%{box-shadow:0 0 0 7px rgba(94,240,166,0)}}
@keyframes seToast{0%{opacity:0;transform:translate(-50%,-6px)}10%,85%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,-4px)}}
.se-title{font-weight:900;letter-spacing:.02em;line-height:.9;text-align:center;background:linear-gradient(180deg,#f1fff6 0%,#9dffb5 45%,#2fd27e 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 4px 0 #0b3a2a) drop-shadow(0 0 28px rgba(94,240,166,.45))}
.se-echo-title{position:absolute;inset:0;color:rgba(111,230,255,.22);-webkit-text-fill-color:rgba(111,230,255,.22);background:none;filter:none;transform:translate(6px,5px);pointer-events:none}
.se-toggle{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:10px 4px;border-bottom:1px solid rgba(130,190,255,.12)}
.se-seg{display:flex;gap:4px;background:rgba(0,0,0,.25);border-radius:10px;padding:3px}
.se-seg button{appearance:none;border:0;background:transparent;color:#a9bfe0;font:inherit;font-weight:700;font-size:13px;padding:6px 10px;border-radius:8px;cursor:pointer}
.se-seg button.on{background:#2fd27e;color:#062418}
.se-node{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:3px;cursor:pointer;background:none;border:0;color:inherit;font:inherit;padding:0}
.se-node .disc{width:50px;height:50px;border-radius:50%;display:grid;place-items:center;font-weight:900;font-size:16px;background:radial-gradient(circle at 35% 30%,#3a5a92,#18294e);border:2px solid rgba(140,200,255,.35);box-shadow:0 4px 0 rgba(0,0,0,.4),inset 0 2px 0 rgba(255,255,255,.12);transition:transform .12s}
.se-node:hover .disc{transform:scale(1.08)}
.se-node.done .disc{background:radial-gradient(circle at 35% 30%,#7dffc0,#1f9e66);color:#062418;border-color:#b8ffd9}
.se-node.next .disc{animation:sePulse 1.6s infinite;border-color:#5ef0a6}
.se-node.locked{cursor:default;opacity:.45}
.se-node.locked:hover .disc{transform:none}
.se-node .nm{font-size:11px;font-weight:700;color:#bcd2f2;white-space:nowrap;text-shadow:0 1px 2px #000}
.se-scroll::-webkit-scrollbar{width:8px;height:8px}.se-scroll::-webkit-scrollbar-thumb{background:rgba(130,190,255,.25);border-radius:8px}
`;

// ======================================================================
export default function SlurpEcho() {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const hudRef = useRef(null);
  const ctrlRef = useRef(null);
  const audioRef = useRef(null);
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const G = useRef(null); // the live game (mutable, read by the render loop)
  const [screen, setScreen] = useState("title");
  const [overlay, setOverlay] = useState(null); // pause | settings | complete | null
  const [settings, setSettings] = useState(() => loadJSON(SETTINGS_KEY, { sound: true, music: true, speed: "normal" }));
  const [progress, setProgress] = useState(() => loadJSON(PROGRESS_KEY, { levels: {}, seen: {} }));
  const [levelIdx, setLevelIdx] = useState(0);
  const [, setTick] = useState(0); // HUD refresh
  const [hint, setHint] = useState(null);
  const [toast, setToast] = useState(null);
  const [result, setResult] = useState(null);
  const [coarse, setCoarse] = useState(false);
  const [mapDistrict, setMapDistrict] = useState(0);
  const [narrow, setNarrow] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const stateRef = useRef({});
  stateRef.current = { screen, overlay, hint, levelIdx, progress };

  const refresh = useCallback(() => setTick((v) => v + 1), []);
  const showToast = useCallback((text, ms = 2200) => {
    setToast({ text, id: Math.random(), ms });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.ms);
    return () => clearTimeout(id);
  }, [toast]);

  // ---------- audio ----------
  useEffect(() => {
    const a = createAudio();
    audioRef.current = a;
    const wake = () => {
      a.ensure();
      a.setSound(settingsRef.current.sound);
      a.setMusic(settingsRef.current.music);
    };
    window.addEventListener("pointerdown", wake, true);
    window.addEventListener("keydown", wake, true);
    return () => {
      window.removeEventListener("pointerdown", wake, true);
      window.removeEventListener("keydown", wake, true);
      a.destroy();
      audioRef.current = null;
    };
  }, []);
  useEffect(() => {
    saveJSON(SETTINGS_KEY, settings);
    const a = audioRef.current;
    if (a) {
      a.setSound(settings.sound);
      a.setMusic(settings.music);
    }
  }, [settings]);
  useEffect(() => saveJSON(PROGRESS_KEY, progress), [progress]);
  const sfx = useCallback((name, ...args) => audioRef.current?.play(name, ...args), []);

  useEffect(() => {
    const mq = window.matchMedia ? window.matchMedia("(pointer: coarse)") : null;
    const upd = () => setCoarse(!!mq?.matches);
    upd();
    mq?.addEventListener?.("change", upd);
    return () => mq?.removeEventListener?.("change", upd);
  }, []);

  // ---------- game model ----------
  const speedMs = () => (SPEEDS.find((s) => s.id === settingsRef.current.speed) || SPEEDS[1]).ms;

  const recompute = useCallback(() => {
    const g = G.current;
    const { L } = g;
    const sim = simulateLoop(L, g.tapes, g.cur);
    g.hist = sim;
    g.W = sim.worlds[sim.worlds.length - 1];
    const t = g.W.t;
    // forecast: what the echoes will do if you stand still from here
    const fc = simulateLoop(L, g.tapes, g.cur, L.maxTicks);
    g.trails = g.tapes.map((tp, e) => {
      const past = [], future = [];
      for (let k = 0; k <= t && k < fc.worlds.length; k++) {
        const w = fc.worlds[k];
        if (w.st[e] !== ALIVE && k > 0) break;
        if (past[past.length - 1] !== w.pos[e]) past.push(w.pos[e]);
      }
      for (let k = t; k < fc.worlds.length; k++) {
        const w = fc.worlds[k];
        if (w.st[e] !== ALIVE) { if (future.length) future.push(w.pos[e]); break; }
        if (future[future.length - 1] !== w.pos[e]) future.push(w.pos[e]);
      }
      return { past, future };
    });
    const lanes = [];
    const n = g.tapes.length + 1;
    for (let e = 0; e < n; e++) {
      const live = e === n - 1;
      const marks = [];
      const src = live ? sim : fc;
      const tape = live ? g.cur : g.tapes[e];
      for (let k = 0; k < L.maxTicks; k++) {
        if (live && k >= g.cur.length) break;
        if (!live && k >= tape.length) { marks.push("end"); break; }
        const ev = src.evs[k + 1] || [];
        let m = tape[k] === WAIT ? "wait" : "move";
        for (const x of ev) {
          if (x.k !== e) continue;
          if (x.type === "bump") m = "bump";
          if (x.type === "slurp") m = "slurp";
          if (x.type === "sink") m = "sink";
          if (x.type === "scald") m = "dead";
          if ((x.type === "move" || x.type === "slide") && m === "move") {
            const tt = L.tile[x.to];
            if (tt === T.PLATE || tt === T.LEVER) m = "ch" + L.ch[x.to];
          }
        }
        marks.push(m);
      }
      lanes.push({ live, marks });
    }
    g.timeline = lanes;
  }, []);

  const startLevel = useCallback((idx) => {
    const def = LEVELS[idx];
    const L = parseLevel(def);
    G.current = {
      idx, def, L, tapes: [], cur: [], W: null, anim: null, fx: [], facing: [],
      disp: { open: new Float32Array(L.n) }, view: null, base: null, spawnAt: performance.now(),
      ripple: { start: performance.now(), dir: 1 }, deadAt: {}, hue: 170 + def.d * 40, won: false,
    };
    recompute();
    const g = G.current;
    for (let i = 0; i < L.n; i++) {
      if (L.tile[i] === T.DOOR || L.tile[i] === T.BRIDGE) g.disp.open[i] = 0;
    }
    g.layoutDirty = true;
    setLevelIdx(idx);
    setScreen("game");
    setOverlay(null);
    setResult(null);
    const prog = stateRef.current.progress;
    if (def.teach && !prog.seen[def.teach]) setHint(def.teach);
    else setHint(null);
    showToast(`${def.id} · ${def.name} — ${def.loops} loop${def.loops > 1 ? "s" : ""}`, 1800);
    refresh();
  }, [recompute, refresh, showToast]);

  const finishWin = useCallback(() => {
    const g = G.current;
    const moves = g.tapes.reduce((a, t) => a + t.length, 0) + g.cur.length;
    const loops = g.tapes.length + 1;
    const stars = starsFor(g.def.id, moves, loops);
    const par = PAR[g.def.id] || { moves, loops };
    setProgress((p) => {
      const prev = p.levels[g.def.id];
      const best = {
        stars: Math.max(stars, prev?.stars || 0),
        moves: Math.min(moves, prev?.moves ?? 1e9),
        loops: Math.min(loops, prev?.loops ?? 1e9),
      };
      return { ...p, levels: { ...p.levels, [g.def.id]: best } };
    });
    setResult({ moves, loops, stars, par, id: g.def.id, idx: g.idx, newBest: true });
    setOverlay("complete");
    [0, 1, 2].forEach((i) => { if (i < stars) setTimeout(() => sfx("star", i), 350 + i * 260); });
  }, [sfx]);

  const handleEvents = useCallback((events, prevW) => {
    const g = G.current;
    const { L } = g;
    const n = g.W.pos.length;
    let anyMove = false, bumped = false;
    for (const e of events) {
      const live = e.k === n - 1;
      if (e.type === "move" || e.type === "slide") {
        if (live) anyMove = true;
        g.facing[e.k] = e.d;
        if (e.type === "move") spawn(g, "dust", (e.from % L.w) + 0.5, Math.floor(e.from / L.w) + 0.8, { n: live ? 4 : 2, speed: 0.6, life: 0.35, size: 0.035, color: live ? "157,255,181" : ECHO[e.k % ECHO.length].rgb });
      } else if (e.type === "bump") {
        g.facing[e.k] = e.d;
        if (live) bumped = true;
      } else if (e.type === "slurp") {
        const x = (e.at % L.w) + 0.5, y = Math.floor(e.at / L.w) + 0.5;
        spawn(g, "spark", x, y, { n: 22, speed: 2.4, life: 0.7, size: 0.05, up: 1.5 });
        spawn(g, "ring", x, y, { n: 1, speed: 0, life: 0.5, size: 0.06 });
        sfx("slurp");
      } else if (e.type === "lever") sfx("lever");
      else if (e.type === "push") sfx("push");
      else if (e.type === "cratefill") { sfx("fill"); spawn(g, "dust", (e.to % L.w) + 0.5, Math.floor(e.to / L.w) + 0.5, { n: 14, speed: 1.4, life: 0.5, size: 0.05, color: "200,160,110" }); }
      else if (e.type === "sink") {
        sfx("sink");
        spawn(g, "spark", (e.at % L.w) + 0.5, Math.floor(e.at / L.w) + 0.5, { n: 18, speed: 1.6, life: 0.6, size: 0.05, color: "200,120,255", up: 1 });
      } else if (e.type === "scald") {
        sfx("scald");
        g.deadAt[e.k] = performance.now();
        spawn(g, "steam", (e.at % L.w) + 0.5, Math.floor(e.at / L.w) + 0.4, { n: 14, speed: 0.7, up: 1.2, life: 1.2, size: 0.14, color: "240,240,255" });
      } else if (e.type === "channel") {
        // which plates / doors changed
        const diff = e.before ^ e.after;
        for (let c = 0; c < 3; c++) if ((diff >> c) & 1) {
          sfx("door", !!((e.after >> c) & 1));
        }
      }
    }
    // plates clicking
    const W = g.W;
    for (let i = 0; i < L.n; i++) {
      if (L.tile[i] !== T.PLATE) continue;
      const was = prevW.pos.some((p, a) => prevW.st[a] === ALIVE && p === i) || prevW.crates.includes(i);
      const is = W.pos.some((p, a) => W.st[a] === ALIVE && p === i) || W.crates.includes(i);
      if (was !== is) sfx("plate", is);
    }
    if (anyMove) sfx("move", { pitch: 0.9 + Math.random() * 0.2 });
    else if (bumped) { sfx("bump"); g.shake = { until: performance.now() + 160, mag: 3 }; }
    else sfx("move", { pitch: 0.7, echo: true });
  }, [sfx]);

  const act = useCallback((kind, d) => {
    const st = stateRef.current;
    const g = G.current;
    if (st.screen !== "game" || !g || st.overlay) return;
    if (st.hint) {
      setProgress((p) => ({ ...p, seen: { ...p.seen, [st.hint]: true } }));
      setHint(null);
      if (kind === "dismiss") return;
    }
    if (kind === "dismiss") return;
    const { L } = g;
    const now = performance.now();
    const li = g.W.pos.length - 1;
    if (kind === "move" || kind === "wait") {
      if (g.won) return;
      if (g.W.st[li] === DEAD || g.W.t >= L.maxTicks) { sfx("deny"); g.shake = { until: now + 160, mag: 4 }; return; }
      const prevW = g.W;
      g.cur.push(kind === "wait" ? WAIT : d);
      recompute();
      const evs = g.hist.evs[g.hist.evs.length - 1] || [];
      g.anim = makeAnim(prevW, g.W, evs, now, speedMs());
      if (kind === "move") g.facing[li] = d;
      handleEvents(evs, prevW);
      if (g.W.won) {
        g.won = true;
        sfx("win");
        const x = (L.exit % L.w) + 0.5, y = Math.floor(L.exit / L.w) + 0.5;
        spawn(g, "spark", x, y, { n: 60, speed: 3.5, life: 1.2, size: 0.06, up: 2, color: "120,255,220" });
        spawn(g, "ring", x, y, { n: 3, speed: 0, life: 0.9, size: 0.12, color: "120,255,220" });
        setTimeout(() => { if (G.current === g) finishWin(); }, speedMs() + 650);
      } else if (g.W.pos[li] === L.exit && g.W.goo !== L.allGoo) {
        sfx("deny");
        showToast("The drain needs every goo drop slurped this loop.");
      }
    } else if (kind === "undo") {
      if (g.won) return;
      if (g.cur.length) {
        const prevW = g.W;
        g.cur.pop();
        recompute();
        g.anim = makeAnim(prevW, g.W, null, now, speedMs() * 0.8, "undo");
        delete g.deadAt[li];
        sfx("undo");
      } else if (g.tapes.length) {
        g.cur = g.tapes.pop();
        recompute();
        g.anim = null;
        g.ripple = { start: now, dir: -1 };
        sfx("rewind");
        showToast("Back into the previous loop");
      } else sfx("deny");
    } else if (kind === "rewind") {
      if (g.won) return;
      if (!g.cur.length) { sfx("deny"); showToast("Make a move first. Then rewind to turn it into an echo."); return; }
      if (g.tapes.length < L.loops - 1) {
        g.tapes.push(g.cur);
        g.cur = [];
        showToast(`Echo #${g.tapes.length} recorded. Loop ${g.tapes.length + 1} of ${L.loops}`);
      } else {
        g.cur = [];
        showToast(L.loops === 1 ? "Retry" : "Last loop. Rewinding retries it without a new echo.");
      }
      recompute();
      g.anim = null;
      g.facing = [];
      g.deadAt = {};
      g.spawnAt = now;
      g.ripple = { start: now, dir: 1 };
      sfx("rewind");
    } else if (kind === "restart") {
      if (!g.tapes.length && !g.cur.length) return;
      g.tapes = [];
      g.cur = [];
      g.won = false;
      recompute();
      g.anim = null;
      g.facing = [];
      g.deadAt = {};
      g.spawnAt = now;
      g.ripple = { start: now, dir: 1 };
      sfx("rewind");
      showToast("Level restarted. All echoes cleared.");
    }
    refresh();
  }, [recompute, handleEvents, refresh, sfx, showToast, finishWin]);

  const nextLevel = useCallback(() => {
    const st = stateRef.current;
    const nx = st.levelIdx + 1;
    if (nx < LEVELS.length && isUnlocked(st.progress, nx)) startLevel(nx);
    else { setScreen("map"); setOverlay(null); }
  }, [startLevel]);

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tg = e.target;
      if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.tagName === "SELECT" || tg.isContentEditable)) return;
      const st = stateRef.current;
      const code = e.code;
      if (st.screen === "title") {
        if (code === "Enter" || code === "Space") { e.preventDefault(); document.getElementById("se-play")?.click(); }
        return;
      }
      if (st.screen === "map") {
        if (code === "Escape") { e.preventDefault(); setScreen("title"); }
        return;
      }
      if (st.overlay === "complete") {
        if (code === "Enter" || code === "Space") { e.preventDefault(); nextLevel(); }
        else if (code === "KeyR" || code === "KeyZ") { e.preventDefault(); startLevel(st.levelIdx); }
        else if (code === "Escape") { e.preventDefault(); setScreen("map"); setOverlay(null); }
        return;
      }
      if (st.overlay) {
        if (code === "Escape") { e.preventDefault(); setOverlay(null); }
        return;
      }
      if (code === "Escape") { e.preventDefault(); if (st.hint) act("dismiss"); else setOverlay("pause"); return; }
      if (code in KEYDIR) { e.preventDefault(); act("move", KEYDIR[code]); return; }
      if (code === "Space" || code === "Period") { e.preventDefault(); act("wait"); return; }
      if (code === "KeyZ" || code === "KeyU") { e.preventDefault(); act("undo"); return; }
      if (code === "KeyR" && e.shiftKey) { e.preventDefault(); act("restart"); return; }
      if (code === "KeyR" || code === "Backspace") { e.preventDefault(); act("rewind"); return; }
      if (code === "Enter" && st.hint) { e.preventDefault(); act("dismiss"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [act, nextLevel, startLevel]);

  // pause when the tab is hidden
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        audioRef.current?.suspend();
        if (stateRef.current.screen === "game" && !stateRef.current.overlay) setOverlay("pause");
      } else audioRef.current?.resume();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // ---------- swipes ----------
  const swipe = useRef(null);
  const onPointerDown = (e) => {
    if (stateRef.current.screen !== "game") return;
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId, done: false };
  };
  const onPointerMove = (e) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId || s.done) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 26) {
      s.done = true;
      act("move", Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
    }
  };
  const onPointerUp = (e) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.done || s.id !== e.pointerId) return;
    if (stateRef.current.hint) act("dismiss");
  };

  // ---------- sizing ----------
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      sizeRef.current = { w: Math.max(1, Math.floor(r.width)), h: Math.max(1, Math.floor(r.height)), dpr };
      const c = canvasRef.current;
      if (c) {
        c.width = Math.round(sizeRef.current.w * dpr);
        c.height = Math.round(sizeRef.current.h * dpr);
        c.style.width = sizeRef.current.w + "px";
        c.style.height = sizeRef.current.h + "px";
      }
      if (G.current) G.current.layoutDirty = true;
      setNarrow(sizeRef.current.w < 560);
      refresh();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [refresh]);

  // ---------- render loop ----------
  useEffect(() => {
    let raf = 0;
    let buf = null;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      const c = canvasRef.current;
      if (!c) return;
      const ctx = c.getContext("2d");
      const { w, h, dpr } = sizeRef.current;
      if (!w || !h) return;
      const now = performance.now();
      const st = stateRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (st.screen !== "game" || !G.current) {
        drawTitleScene(ctx, w, h, now, st.screen);
        return;
      }
      const g = G.current;
      const hudH = hudRef.current ? hudRef.current.offsetHeight + 8 : 60;
      const ctrlH = ctrlRef.current ? ctrlRef.current.offsetHeight + 6 : 0;
      const lanes = (g.tapes.length + 1) + (g.L.tile.includes(T.VENT) ? 1 : 0);
      const tlH = Math.min(26 + lanes * 15, 104);
      if (g.layoutDirty || !g.view || g.view.cw !== w || g.view.ch !== h || g.view.top !== hudH || g.view.bottom !== ctrlH + tlH + 10) {
        g.view = computeView(g.L, w, h, hudH, ctrlH + tlH + 10);
        g.toastBottom = ctrlH + tlH + 22;
        g.base = buildBase(g, dpr);
        g.layoutDirty = false;
      }
      ambientFx(g, now);
      const rp = g.ripple ? (now - g.ripple.start) / 750 : 2;
      const rippling = rp < 1;
      let target = ctx;
      if (rippling) {
        if (!buf || buf.width !== c.width || buf.height !== c.height) {
          buf = document.createElement("canvas");
          buf.width = c.width;
          buf.height = c.height;
        }
        target = buf.getContext("2d");
        target.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      drawBoard(target, g, now);
      const tlW = Math.min(w - 20, Math.max(280, g.L.maxTicks * 26 + 60));
      drawTimeline(target, g, { x: (w - tlW) / 2, y: h - ctrlH - tlH - 6, w: tlW, h: tlH }, now);
      if (rippling) drawRipple(ctx, buf, g, rp, w, h, dpr, now);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ---------- UI ----------
  const g = G.current;
  const stars = totalStars(progress);
  const firstOpen = useMemo(() => {
    for (let i = 0; i < LEVELS.length; i++) if (!progress.levels[LEVELS[i].id] && isUnlocked(progress, i)) return i;
    return Math.max(0, LEVELS.findLastIndex((l, i) => isUnlocked(progress, i)));
  }, [progress]);

  const setS = (patch) => setSettings((s) => ({ ...s, ...patch }));
  const SettingsRows = () => (
    <div>
      <div className="se-toggle">
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}><Icon d={settings.sound ? IC.sound : IC.mute} /> Sound effects</span>
        <div className="se-seg"><button className={settings.sound ? "on" : ""} onClick={() => setS({ sound: true })}>On</button><button className={!settings.sound ? "on" : ""} onClick={() => setS({ sound: false })}>Off</button></div>
      </div>
      <div className="se-toggle">
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}><Icon d={IC.music} /> Music</span>
        <div className="se-seg"><button className={settings.music ? "on" : ""} onClick={() => setS({ music: true })}>On</button><button className={!settings.music ? "on" : ""} onClick={() => setS({ music: false })}>Off</button></div>
      </div>
      <div className="se-toggle" style={{ borderBottom: 0 }}>
        <span>Move speed</span>
        <div className="se-seg">{SPEEDS.map((s) => <button key={s.id} className={settings.speed === s.id ? "on" : ""} onClick={() => setS({ speed: s.id })}>{s.label}</button>)}</div>
      </div>
    </div>
  );

  const loops = g ? g.L.loops : 1;
  const used = g ? g.tapes.length : 0;
  const gooGot = g ? countBits(g.W.goo) : 0;
  const liveDead = g && g.W.st[g.W.pos.length - 1] === DEAD;

  return (
    <div ref={rootRef} className="se-root" style={{ flex: 1, minHeight: 0, position: "relative" }}>
      <style>{CSS}</style>
      <canvas
        ref={canvasRef}
        style={{ position: "absolute", inset: 0, display: "block", touchAction: "none" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { swipe.current = null; }}
      />

      {/* ---------------- TITLE ---------------- */}
      {screen === "title" && (
        <div className="se-fade" style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, padding: 20 }}>
          <div style={{ position: "relative", fontSize: "clamp(44px, 11vw, 112px)" }}>
            <div className="se-title">SLURP<br />ECHO</div>
            <div className="se-title se-echo-title" aria-hidden="true">SLURP<br />ECHO</div>
          </div>
          <div style={{ color: "#9fb8dd", fontWeight: 700, letterSpacing: ".18em", textTransform: "uppercase", fontSize: "clamp(10px, 2.4vw, 13px)", textAlign: "center", marginBottom: 14 }}>
            Every loop leaves an echo. Work with your past selves.
          </div>
          <button id="se-play" className="se-btn big primary" onClick={() => startLevel(firstOpen)}>
            <Icon d={IC.play} fill="currentColor" sw={1} /> {Object.keys(progress.levels).length ? "Continue" : "Play"}
          </button>
          <button className="se-btn big" onClick={() => { setMapDistrict(LEVELS[firstOpen].d); setScreen("map"); }}><Icon d={IC.grid} /> Levels</button>
          <button className="se-btn big ghost" onClick={() => setOverlay("settings")}><Icon d={IC.gear} /> Settings</button>
          <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 6, color: "#ffd166", fontWeight: 800 }}>
            <Star on size={18} /> {stars} / {LEVELS.length * 3}
          </div>
          <div style={{ position: "absolute", bottom: 12, fontSize: 11, color: "#6f86ad", textAlign: "center", padding: "0 10px" }}>
            {coarse ? "Swipe to move · buttons for wait, undo and rewind" : "Arrows/WASD move · Space wait · Z undo · R rewind · Shift+R restart · Esc pause"}
          </div>
        </div>
      )}

      {/* ---------------- MAP ---------------- */}
      {screen === "map" && (
        <LevelMap
          progress={progress}
          district={mapDistrict}
          setDistrict={setMapDistrict}
          onBack={() => setScreen("title")}
          onPick={(i) => { sfx("click"); startLevel(i); }}
          stars={stars}
          firstOpen={firstOpen}
          narrow={narrow}
        />
      )}

      {/* ---------------- GAME HUD ---------------- */}
      {screen === "game" && g && (
        <>
          <div ref={hudRef} style={{ position: "absolute", top: 8, left: 8, right: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", pointerEvents: "none" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, pointerEvents: "auto", minWidth: 0 }}>
              <button className="se-btn icon" title="Pause (Esc)" onClick={() => setOverlay("pause")}><Icon d={IC.pause} /></button>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 11, color: "#7f98c0", fontWeight: 800, letterSpacing: ".12em" }}>{DISTRICTS[g.def.d].name.toUpperCase()} · {g.def.id}</div>
                <div style={{ fontSize: 16, fontWeight: 900, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{g.def.name}</div>
              </div>
            </div>
            <div style={{ flex: 1 }} />
            <div style={{ display: "flex", alignItems: "center", gap: 10, background: "rgba(8,14,30,.72)", border: "1px solid rgba(130,190,255,.16)", borderRadius: 14, padding: "6px 12px", pointerEvents: "auto" }}>
              <div title="Loops: each rewind records an echo" style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <span style={{ fontSize: 11, color: "#8aa1c8", fontWeight: 800 }}>LOOP</span>
                {Array.from({ length: loops }, (_, k) => {
                  const isEcho = k < used, isCur = k === used;
                  const col = isEcho ? ECHO[k % ECHO.length].main : isCur ? "#9dffb5" : "transparent";
                  return (
                    <span key={k} style={{ width: 20, height: 20, borderRadius: 10, display: "grid", placeItems: "center", fontSize: 11, fontWeight: 900, color: "#08101f", background: isEcho ? col : "transparent", border: `2px ${isCur || isEcho ? "solid" : "dashed"} ${isCur ? "#9dffb5" : isEcho ? col : "rgba(140,170,220,.4)"}`, boxShadow: isCur ? "0 0 10px rgba(157,255,181,.6)" : isEcho ? `0 0 8px ${col}` : "none" }}>
                      {isEcho ? k + 1 : isCur ? <span style={{ width: 8, height: 8, borderRadius: 4, background: "#9dffb5" }} /> : ""}
                    </span>
                  );
                })}
              </div>
              <div style={{ width: 1, alignSelf: "stretch", background: "rgba(130,190,255,.18)" }} />
              <div title="Goo slurped this loop" style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 900, color: gooGot === g.L.goo.length ? "#b6ff5c" : "#e9f6ff" }}>
                <GooIcon /> {gooGot}/{g.L.goo.length}
              </div>
              <div style={{ width: 1, alignSelf: "stretch", background: "rgba(130,190,255,.18)" }} />
              <div title="Ticks this loop" style={{ fontWeight: 900, fontVariantNumeric: "tabular-nums", color: g.W.t >= g.L.maxTicks ? "#ff9a3c" : "#e9f6ff" }}>
                <span style={{ fontSize: 11, color: "#8aa1c8", fontWeight: 800 }}>TICK </span>{g.W.t}/{g.L.maxTicks}
              </div>
            </div>
            {!coarse && (
              <div style={{ display: "flex", gap: 6, pointerEvents: "auto" }}>
                {g.def.teach && <button className="se-btn icon" title="Show the tip again" onClick={() => setHint(g.def.teach)}><Icon d={IC.help} /></button>}
                <button className="se-btn" title="Undo (Z)" onClick={() => act("undo")}><Icon d={IC.undo} /> Undo <span className="se-kbd">Z</span></button>
                <button className="se-btn" title="Rewind: end this loop (R)" onClick={() => act("rewind")} style={{ borderColor: "rgba(111,230,255,.5)" }}><Icon d={IC.rewind} /> Rewind <span className="se-kbd">R</span></button>
                <button className="se-btn icon" title="Restart level, clear echoes (Shift+R)" onClick={() => act("restart")}><Icon d={IC.restart} /></button>
              </div>
            )}
          </div>

          {(liveDead || g.W.t >= g.L.maxTicks) && !g.won && (
            <div className="se-fade" style={{ position: "absolute", left: "50%", top: (hudRef.current?.offsetHeight || 50) + 18, transform: "translateX(-50%)", background: "rgba(60,20,10,.85)", border: "1px solid rgba(255,154,60,.5)", color: "#ffd2a8", borderRadius: 12, padding: "8px 14px", fontWeight: 800, fontSize: 14, pointerEvents: "none", whiteSpace: "nowrap" }}>
              {liveDead ? "Scalded!" : "Out of ticks."} {coarse ? "Undo or Rewind." : "Z undo · R rewind"}
            </div>
          )}

          {coarse && (
            <div ref={ctrlRef} style={{ position: "absolute", left: 8, right: 8, bottom: 8, display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 8 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 46px)", gridTemplateRows: "repeat(2, 42px)", gap: 4 }}>
                <span />
                <PadBtn onClick={() => act("move", 0)} d={IC.up} />
                <span />
                <PadBtn onClick={() => act("move", 3)} d={IC.left} />
                <PadBtn onClick={() => act("move", 2)} d={IC.down} />
                <PadBtn onClick={() => act("move", 1)} d={IC.right} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 66px)", gap: 4 }}>
                <ActBtn onClick={() => act("wait")} d={IC.wait} label="Wait" />
                <ActBtn onClick={() => act("undo")} d={IC.undo} label="Undo" />
                <ActBtn onClick={() => act("rewind")} d={IC.rewind} label="Rewind" hi />
                <ActBtn onClick={() => act("restart")} d={IC.restart} label="Reset" />
              </div>
            </div>
          )}

          {hint && TEACH[hint] && (
            <div className="se-fade se-panel" onClick={() => act("dismiss")} style={{ position: "absolute", left: "50%", top: (hudRef.current?.offsetHeight || 50) + 18, transform: "translateX(-50%)", width: "min(460px, calc(100% - 24px))", padding: "14px 16px", cursor: "pointer", borderColor: "rgba(157,255,181,.45)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: ".16em", color: "#062418", background: "#5ef0a6", borderRadius: 6, padding: "2px 6px" }}>NEW</span>
                <span style={{ fontWeight: 900, fontSize: 16 }}>{TEACH[hint].title}</span>
              </div>
              <div style={{ color: "#c7d8f2", fontSize: 14, lineHeight: 1.45 }}>{TEACH[hint].text}</div>
              <div style={{ marginTop: 8, textAlign: "right", fontSize: 12, color: "#7fe8b0", fontWeight: 800 }}>{coarse ? "Tap to continue" : "Got it  (Enter)"}</div>
            </div>
          )}
        </>
      )}

      {toast && (
        <div key={toast.id} style={{ position: "absolute", left: "50%", bottom: (screen === "game" ? (G.current?.toastBottom || 120) : 40), transform: "translateX(-50%)", animation: `seToast ${toast.ms}ms ease forwards`, background: "rgba(8,14,30,.9)", border: "1px solid rgba(130,190,255,.3)", borderRadius: 12, padding: "8px 14px", fontWeight: 800, fontSize: 14, pointerEvents: "none", maxWidth: "calc(100% - 24px)", textAlign: "center", boxShadow: "0 8px 24px rgba(0,0,0,.5)" }}>
          {toast.text}
        </div>
      )}

      {/* ---------------- OVERLAYS ---------------- */}
      {overlay && (
        <div style={{ position: "absolute", inset: 0, background: "rgba(3,6,16,.6)", backdropFilter: "blur(3px)", display: "grid", placeItems: "center", padding: 12 }} onClick={(e) => { if (e.target === e.currentTarget && overlay !== "complete") setOverlay(null); }}>
          {overlay === "pause" && (
            <div className="se-panel se-fade" style={{ width: "min(380px, 100%)", padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 24, fontWeight: 900, textAlign: "center" }}>Paused</div>
              <button className="se-btn big primary" onClick={() => setOverlay(null)}><Icon d={IC.play} fill="currentColor" sw={1} /> Resume</button>
              <button className="se-btn big" onClick={() => { setOverlay(null); act("restart"); }}><Icon d={IC.restart} /> Restart level</button>
              <button className="se-btn big" onClick={() => { setMapDistrict(g ? g.def.d : 0); setOverlay(null); setScreen("map"); }}><Icon d={IC.grid} /> Levels</button>
              {SettingsRows()}
              <button className="se-btn ghost" style={{ alignSelf: "center" }} onClick={() => { setOverlay(null); setScreen("title"); }}>Title screen</button>
            </div>
          )}
          {overlay === "settings" && (
            <div className="se-panel se-fade" style={{ width: "min(400px, 100%)", padding: 20 }}>
              <div style={{ fontSize: 22, fontWeight: 900, marginBottom: 6 }}>Settings</div>
              {SettingsRows()}
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, gap: 8 }}>
                <button className="se-btn ghost" onClick={() => {
                  if (window.confirm("Erase all Slurp Echo progress and stars?")) setProgress({ levels: {}, seen: {} });
                }}>Reset progress</button>
                <button className="se-btn primary" onClick={() => setOverlay(null)}>Done</button>
              </div>
            </div>
          )}
          {overlay === "complete" && result && (
            <div className="se-panel se-fade" style={{ width: "min(400px, 100%)", padding: "22px 20px", textAlign: "center" }}>
              <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: ".2em", color: "#7fe8b0" }}>DRAINED!</div>
              <div style={{ fontSize: 24, fontWeight: 900, margin: "4px 0 10px" }}>{LEVELS[result.idx].name}</div>
              <div style={{ display: "flex", justifyContent: "center", gap: 10, marginBottom: 14 }}>
                {[0, 1, 2].map((i) => (
                  <span key={i} style={{ animation: i < result.stars ? `sePop .45s ${0.3 + i * 0.26}s both` : "none", opacity: i < result.stars ? 1 : 0.35 }}>
                    <Star on={i < result.stars} size={44} />
                  </span>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "6px 12px", textAlign: "left", background: "rgba(0,0,0,.25)", borderRadius: 12, padding: "10px 14px", fontSize: 14 }}>
                <span><Star on size={13} /> Drained</span><span style={{ color: "#7fe8b0", fontWeight: 800 }}>yes</span>
                <span><Star on={result.loops <= result.par.loops} size={13} /> Loops used</span>
                <span style={{ fontWeight: 800, color: result.loops <= result.par.loops ? "#7fe8b0" : "#ffb38a" }}>{result.loops} <span style={{ color: "#7f98c0" }}>/ best {result.par.loops}</span></span>
                <span><Star on={result.moves <= result.par.moves} size={13} /> Total moves</span>
                <span style={{ fontWeight: 800, color: result.moves <= result.par.moves ? "#7fe8b0" : "#ffb38a" }}>{result.moves} <span style={{ color: "#7f98c0" }}>/ par {result.par.moves}</span></span>
              </div>
              {result.moves > result.par.moves && (
                <div style={{ fontSize: 12, color: "#9fb8dd", marginTop: 8 }}>Par counts every recorded move across all loops. Shorter echoes help.</div>
              )}
              <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 16, flexWrap: "wrap" }}>
                <button className="se-btn" onClick={() => startLevel(result.idx)}><Icon d={IC.restart} /> Replay</button>
                <button className="se-btn" onClick={() => { setMapDistrict(LEVELS[result.idx].d); setOverlay(null); setScreen("map"); }}><Icon d={IC.grid} /> Levels</button>
                <button className="se-btn primary" onClick={nextLevel}>Next <Icon d={IC.right} /></button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ActBtn({ onClick, d, label, hi }) {
  return (
    <button className="se-btn" onClick={onClick} style={{ height: 42, padding: "2px 4px", flexDirection: "column", gap: 1, justifyContent: "center", fontSize: 11, borderColor: hi ? "rgba(111,230,255,.65)" : undefined }}>
      <Icon d={d} size={17} /> {label}
    </button>
  );
}

function PadBtn({ onClick, d }) {
  return (
    <button className="se-btn icon" onClick={onClick} style={{ width: 46, height: 42, justifyContent: "center", padding: 0 }}>
      <Icon d={d} size={20} sw={2.6} />
    </button>
  );
}

function GooIcon() {
  return (
    <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true">
      <path d="M7 1C9 5 13 8 13 12a6 6 0 01-12 0C1 8 5 5 7 1z" fill="#b6ff5c" stroke="#5fd13a" strokeWidth="1.2" />
      <ellipse cx="4.6" cy="11.5" rx="1.2" ry="2" fill="rgba(255,255,255,.7)" />
    </svg>
  );
}

function countBits(v) {
  let c = 0;
  while (v) { c += v & 1; v >>= 1; }
  return c;
}

// ---------- level map ----------
function LevelMap({ progress, district, setDistrict, onBack, onPick, stars, firstOpen, narrow }) {
  const D = DISTRICTS[district];
  const unlockedD = stars >= D.need;
  const idxs = LEVELS.map((l, i) => i).filter((i) => LEVELS[i].d === district);
  const dStars = idxs.reduce((a, i) => a + (progress.levels[LEVELS[i].id]?.stars || 0), 0);
  // snake layout: 4 per row (2 on narrow screens)
  const per = narrow ? 2 : 4;
  const rows = Math.ceil(idxs.length / per);
  const pos = idxs.map((_, k) => {
    const row = Math.floor(k / per), col = k % per;
    const c = row % 2 ? per - 1 - col : col;
    return narrow ? [25 + c * 50, 10 + row * (80 / (rows - 1))] : [12 + c * 25.3, 30 + row * 42];
  });
  const pathD = pos.map((p, k) => (k ? "L" : "M") + p[0] + " " + p[1]).join(" ");
  return (
    <div className="se-fade" style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", padding: 12, gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <button className="se-btn icon" onClick={onBack} title="Back (Esc)"><Icon d={IC.back} /></button>
        <div style={{ fontWeight: 900, fontSize: 20 }}>Districts</div>
        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 900, color: "#ffd166" }}><Star on size={18} /> {stars}/{LEVELS.length * 3}</div>
      </div>
      <div style={{ display: "flex", gap: 6, overflowX: "auto" }} className="se-scroll">
        {DISTRICTS.map((d) => {
          const open = stars >= d.need;
          return (
            <button key={d.id} className="se-btn" onClick={() => setDistrict(d.id)} style={{ flex: "1 0 auto", justifyContent: "center", background: d.id === district ? `linear-gradient(180deg,hsl(${d.hue} 60% 42%),hsl(${d.hue} 60% 24%))` : undefined, borderColor: d.id === district ? `hsl(${d.hue} 80% 70%)` : undefined, opacity: open ? 1 : 0.6 }}>
              {!open && <Icon d={IC.lock} size={14} />}{d.id + 1}. {d.name}
            </button>
          );
        })}
      </div>
      <div className="se-panel" style={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden", background: `radial-gradient(ellipse at 50% 0%, hsla(${D.hue},60%,30%,.45), rgba(10,17,36,.94) 70%)` }}>
        <div style={{ position: "absolute", left: 16, top: 12, right: 16, display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontWeight: 900, fontSize: 22 }}>{D.name}</div>
          <div style={{ color: "#9fb8dd", fontSize: 13, fontWeight: 700 }}>{D.sub}</div>
          <div style={{ flex: 1 }} />
          <div style={{ fontWeight: 800, color: "#ffd166", fontSize: 13 }}><Star on size={13} /> {dStars}/24</div>
        </div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: "54px 8px 8px 8px", width: "calc(100% - 16px)", height: "calc(100% - 62px)" }}>
          <path d={pathD} fill="none" stroke="rgba(10,20,40,.9)" strokeWidth="7" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 22 }} strokeLinejoin="round" strokeLinecap="round" />
          <path d={pathD} fill="none" stroke={`hsla(${D.hue},55%,45%,.65)`} vectorEffect="non-scaling-stroke" style={{ strokeWidth: 14 }} strokeLinejoin="round" strokeLinecap="round" />
          <path d={pathD} fill="none" stroke={`hsla(${D.hue},90%,75%,.35)`} vectorEffect="non-scaling-stroke" style={{ strokeWidth: 3 }} strokeDasharray="2 3" strokeLinejoin="round" />
        </svg>
        <div style={{ position: "absolute", inset: "54px 8px 8px 8px" }}>
          {idxs.map((i, k) => {
            const lv = LEVELS[i];
            const rec = progress.levels[lv.id];
            const open = isUnlocked(progress, i);
            const cls = `se-node${rec ? " done" : ""}${!open ? " locked" : ""}${i === firstOpen && open && !rec ? " next" : ""}`;
            return (
              <button key={lv.id} className={cls} style={{ left: pos[k][0] + "%", top: pos[k][1] + "%" }} onClick={() => open && onPick(i)} disabled={!open} title={open ? `${lv.id} ${lv.name}` : "Locked"}>
                <span className="disc">{open ? lv.id : <Icon d={IC.lock} size={18} />}</span>
                <span style={{ display: "flex", gap: 1 }}>{[0, 1, 2].map((s) => <Star key={s} on={(rec?.stars || 0) > s} size={12} />)}</span>
                <span className="nm">{lv.name}</span>
              </button>
            );
          })}
        </div>
        {!unlockedD && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(4,8,20,.55)" }}>
            <div className="se-panel" style={{ padding: "16px 20px", textAlign: "center" }}>
              <Icon d={IC.lock} size={28} />
              <div style={{ fontWeight: 900, fontSize: 18, marginTop: 6 }}>Locked</div>
              <div style={{ color: "#9fb8dd", fontSize: 14, marginTop: 4 }}>Collect <b style={{ color: "#ffd166" }}>{D.need}</b> stars to open {D.name}. You have {stars}.</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- title / map backdrop ----------
const titleCache = { key: "", c: null };
function drawTitleScene(ctx, w, h, now, screen) {
  const dpr = ctx.getTransform().a;
  const key = `${w}x${h}x${dpr}`;
  if (titleCache.key !== key) {
    const c = document.createElement("canvas");
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const x = c.getContext("2d");
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBackdrop(x, w, h, 190);
    titleCache.key = key;
    titleCache.c = c;
  }
  ctx.drawImage(titleCache.c, 0, 0, w, h);
  const t = now / 1000;
  const s = Math.max(36, Math.min(w, h) * 0.085);
  // floor strip
  const fy = h * 0.82;
  ctx.fillStyle = "rgba(20,50,62,0.55)";
  ctx.fillRect(0, fy - s * 0.1, w, s * 1.3);
  ctx.fillStyle = "rgba(140,230,230,0.08)";
  for (let x = ((t * 20) % s) - s; x < w; x += s) ctx.fillRect(x, fy - s * 0.1, 1, s * 1.3);
  // rising goo motes
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let k = 0; k < 26; k++) {
    const sp = 0.03 + ((k * 37) % 11) / 260;
    const y = h - (((t * sp + k * 0.137) % 1) * (h + 40)) + 20;
    const x = (((k * 0.618) % 1) * w + Math.sin(t * 0.6 + k) * 20);
    glow(ctx, x, y, 10 + (k % 5) * 4, `rgba(${k % 3 ? "170,255,90" : "111,230,255"},0.16)`);
  }
  ctx.restore();
  if (screen !== "title") return;
  // a blob running a loop, echoes trailing
  const cx = w / 2, path = (p) => {
    const a = p * Math.PI * 2;
    return [cx + Math.cos(a) * Math.min(w * 0.38, 420), fy + s * 0.5 + Math.sin(a * 2) * s * 0.12];
  };
  for (let e = 3; e >= 0; e--) {
    const p = (t * 0.07 - e * 0.045) % 1;
    const [x, y] = path(p);
    const sq = Math.sin(t * 6 - e) * 0.15;
    if (e === 0) drawBlob(ctx, x, y, s, { sq, look: [Math.sign(-Math.sin(p * Math.PI * 2)) || 1, 0.1], t, mode: "live" });
    else drawBlob(ctx, x, y, s, { sq, look: [Math.sign(-Math.sin(p * Math.PI * 2)) || 1, 0.1], t: t + e, mode: "echo", rgb: ECHO[(e - 1) % ECHO.length].rgb, alpha: 0.85 - e * 0.15 });
  }
  for (let k = 0; k < 5; k++) {
    const x = (w * (k + 0.5)) / 5 + Math.sin(k * 3) * 30;
    drawGooDrop(ctx, x, fy + s * 0.15 + Math.sin(t * 2 + k) * 3, s * 0.12, t, 0.85);
  }
}

// ---------- the time ripple when a loop starts ----------
function drawRipple(ctx, buf, g, p, w, h, dpr, now) {
  const { L, view } = g;
  const sx = view.ox + ((L.start % L.w) + 0.5) * view.s;
  const sy = view.oy + (Math.floor(L.start / L.w) + 0.5) * view.s;
  const R = Math.hypot(Math.max(sx, w - sx), Math.max(sy, h - sy));
  const f = g.ripple.dir > 0 ? p : 1 - p;
  const r = f * R;
  const amp = 14 * (1 - p);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#070b18";
  ctx.fillRect(0, 0, buf.width, buf.height);
  const strip = Math.max(2, Math.round(3 * dpr));
  for (let y = 0; y < buf.height; y += strip) {
    const yy = y / dpr;
    const dy = Math.abs(yy - sy);
    const near = dy < r ? Math.exp(-Math.pow((r - dy) / 70, 2)) : 0;
    const off = (Math.sin(yy * 0.06 + now / 40) * amp * (0.35 + near)) * dpr;
    ctx.drawImage(buf, 0, y, buf.width, strip, off, y, buf.width, strip);
  }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const cols = ["111,230,255", "157,255,181", "196,155,255"];
  cols.forEach((c, i) => {
    ctx.strokeStyle = `rgba(${c},${0.5 * (1 - p)})`;
    ctx.lineWidth = 3 + 10 * (1 - p);
    ctx.beginPath();
    ctx.arc(sx + (i - 1) * 3, sy, Math.max(1, r - i * 8), 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.fillStyle = `rgba(120,255,220,${0.12 * (1 - p)})`;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
