import { useEffect, useRef, useState } from "react";
import { Game, TOOLS, SANDBOX_TOOLS } from "./game.js";
import { LEVELS, REGIONS, sandboxLevel, titleLevel, levelIndex } from "./levels.js";
import { Renderer } from "./render.js";
import { Sound } from "./audio.js";
import { Icon } from "./icons.jsx";
import { CSS } from "./styles.js";

// Puddle Kingdom: a liquid-physics puzzle city builder. You shape the land
// and the water finds its own way; the puddlings just want a drink, a bite
// of honey and a dry home.

const KEY = "schlorp_puddle_";
const load = (k, d) => { try { const v = localStorage.getItem(KEY + k); return v ? JSON.parse(v) : d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* ignore */ } };
const DT = 1 / 30;

function goalText(g, game) {
  switch (g.type) {
    case "happy": return { icon: "heart", text: `Keep ${g.count} puddlings happy for ${g.time}s`, sub: `${game ? game.happyCount ?? 0 : 0} happy now` };
    case "fill": return { icon: "drop", text: "Fill the festival pond to the line", sub: g.done ? "Done!" : g.fillProg >= 1 ? "Hold it there..." : "" };
    case "deliver": return { icon: "honey", text: `Bring ${g.amount} honey to the jar`, sub: game ? `${Math.floor(game.jar.amount)} / ${g.amount}` : "" };
    case "survive": return { icon: "shield", text: `Weather it for ${g.time}s`, sub: game ? `${Math.max(0, Math.ceil(g.time - game.t))}s to go` : "" };
    case "bridge": return { icon: "flag", text: "Connect the two flags with dry land", sub: g.done ? "Done!" : "" };
    default: return { icon: "star", text: "", sub: "" };
  }
}
function failTexts(lv) {
  const f = lv.fail || {};
  const out = [];
  if (f.maxLost === 0) out.push("Don't lose a single house");
  else if (f.maxLost > 0) out.push(`Lose at most ${f.maxLost} house`);
  if (f.bakery) out.push("Keep the bakery dry");
  if (f.timeLimit) out.push("Finish before sunset");
  return out;
}
const MOOD_LINE = {
  Happy: "Feeling bubbly and content.",
  Thirsty: "Parched! Needs clean water nearby.",
  Hungry: "Tummy rumbling. Wants honey.",
  Soggy: "Home is flooding!",
  "Too hot": "Lava is far too close.",
  Homeless: "Lost their home and is moving away.",
};

function randomSandbox() {
  const lv = sandboxLevel();
  const seed = Math.floor(Math.random() * 1e6);
  const R = (a, b) => a + Math.random() * (b - a);
  const t = [["noise", 0.5, 0.12]];
  for (let k = 0; k < 4; k++) t.push(["hill", R(4, 36), R(3, 25), R(3, 6), R(1, 2.6)]);
  for (let k = 0; k < 2; k++) { const x = R(8, 32), y = R(6, 22); t.push(["basin", x, y, R(2.5, 4.5), R(0.8, 1.6)], ["paint", "sand", "circle", x, y, 3]); }
  if (Math.random() < 0.6) t.push(["paint", "rock", "circle", R(5, 35), R(4, 24), R(1.5, 3)]);
  return { ...lv, seed, terrain: t, sources: [{ kind: "spring", x: Math.floor(R(5, 35)), y: Math.floor(R(4, 24)) }], houses: [] };
}

export default function PuddleKingdom() {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const eng = useRef(null);
  const [screen, setScreen] = useState("title");
  const [overlay, setOverlay] = useState(null);
  const [hud, setHud] = useState(null);
  const [tool, setToolState] = useState("hand");
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(() => load("progress", {}));
  const [settings, setSettings] = useState(() => ({ sound: true, music: true, quality: "high", ...load("settings", {}) }));
  const [tips, setTips] = useState(() => load("tips", {}));
  const [card, setCard] = useState(null);
  const [toast, setToast] = useState(null);
  const [tip, setTip] = useState(null);
  const [levelId, setLevelId] = useState(null);
  const [result, setResult] = useState(null);
  const [starAnim, setStarAnim] = useState(0);
  const [hasSave, setHasSave] = useState(() => !!load("sandbox", null));

  // keep a mutable mirror of UI state for the game loop
  const ui = { screen, overlay, tool, speed, paused, settings, levelId };
  if (eng.current) Object.assign(eng.current.ui, ui);

  const showToast = (text, kind = "") => {
    const e = eng.current;
    if (e && e.lastToast === text && performance.now() - e.lastToastAt < 2500) return;
    if (e) { e.lastToast = text; e.lastToastAt = performance.now(); }
    setToast({ text, kind, id: Math.random() });
  };

  const setTool = (t) => {
    setToolState(t);
    const e = eng.current;
    if (e) { e.action = null; e.link = null; }
    if (t !== "hand" && !tips[t] && TOOLS[t]) setTip(t);
    else setTip(null);
    e?.sound.play("select");
  };
  const dismissTip = () => {
    if (!tip) return;
    const nt = { ...tips, [tip]: 1 };
    setTips(nt); save("tips", nt); setTip(null);
  };

  // ---------- engine setup ----------
  useEffect(() => {
    const canvas = canvasRef.current, root = rootRef.current;
    const renderer = new Renderer(canvas);
    renderer.quality = settings.quality;
    const sound = new Sound();
    sound.sfxOn = settings.sound; sound.musicOn = settings.music;
    const e = {
      renderer, sound, game: null, ui: { ...ui }, acc: 0, last: performance.now(), raf: 0, hidden: document.hidden,
      ptrs: new Map(), action: null, gesture: null, hover: null, keys: new Set(), hudAt: 0, shake: 0, time: 0,
      prevGoals: [], prevClouds: 0, titleGame: null,
    };
    eng.current = e;

    const startTitle = () => {
      const g = new Game(titleLevel());
      for (let k = 0; k < 30 * 25; k++) g.tick(DT);
      e.titleGame = g;
      e.game = g;
      renderer.insets = { top: 0, bottom: 0, left: 0, right: 0 };
      renderer.setGame(g);
    };
    e.startTitle = startTitle;

    const resize = () => {
      const r = root.getBoundingClientRect();
      renderer.resize(Math.max(1, r.width), Math.max(1, r.height), window.devicePixelRatio || 1);
      if (e.ui.screen === "play") {
        const top = root.querySelector(".pk-top"), tb = root.querySelector(".pk-tools");
        const ti = top ? top.getBoundingClientRect().bottom - r.top + 6 : 80;
        const bi = tb ? r.bottom - tb.getBoundingClientRect().top + 6 : 96;
        renderer.insets = { top: Math.min(ti, r.height * 0.4), bottom: Math.min(bi, r.height * 0.3), left: 0, right: 0 };
      } else renderer.insets = { top: 0, bottom: 0, left: 0, right: 0 };
      if (e.game) renderer.fit();
    };
    e.resize = resize;
    resize();
    startTitle();
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(root);

    const loop = (now) => {
      e.raf = requestAnimationFrame(loop);
      let dt = (now - e.last) / 1000;
      e.last = now;
      if (e.hidden) return;
      dt = Math.min(dt, 0.1);
      e.time += dt;
      const g = e.game;
      if (!g) return;
      const U = e.ui;
      const playing = U.screen === "play";
      const running = playing ? !U.overlay && !U.paused : true;
      if (running) {
        e.acc += dt * (playing ? U.speed : 1);
        let n = 0;
        while (e.acc >= DT && n < 10) { g.tick(DT); e.acc -= DT; n++; }
        if (n >= 10) e.acc = 0;
      }
      // keyboard pan
      if (playing && e.keys.size) {
        const sp = 14 * dt;
        const c = renderer.cam;
        if (e.keys.has("left")) c.x -= sp; if (e.keys.has("right")) c.x += sp;
        if (e.keys.has("up")) c.y -= sp; if (e.keys.has("down")) c.y += sp;
        renderer.clampCam();
      }
      // hold to keep digging
      const a = e.action;
      if (a && a.kind === "stroke" && g.stroke) {
        a.hold += dt;
        if (a.hold > 0.17) { a.hold = 0; g.dab(a.tool, a.cx, a.cy); }
      }
      // title camera drift
      if (!playing && g === e.titleGame) {
        const c = renderer.cam;
        c.x = g.W / 2 + Math.sin(e.time * 0.07) * 1.5;
        c.y = g.H / 2 + 0.4 + Math.cos(e.time * 0.05) * 0.8;
        if (g.t > 400) { g.t = 60; }
      }
      handleEvents(g);
      sound.setFlow(g.world.flowTotal, playing ? running : true);
      // shake
      const c = renderer.cam;
      let sx = 0, sy = 0;
      if (e.shake > 0) { e.shake -= dt; sx = (Math.random() - 0.5) * e.shake * 0.6; sy = (Math.random() - 0.5) * e.shake * 0.6; c.x += sx; c.y += sy; }
      const showHover = playing && !U.overlay;
      renderer.draw(e.time, running ? dt : dt * 0.3, { hover: showHover ? e.hover : null, tool: U.tool, link: e.link });
      c.x -= sx; c.y -= sy;
      if (playing && now - e.hudAt > 120) { e.hudAt = now; pushHud(); }
    };
    e.raf = requestAnimationFrame(loop);

    const onVis = () => {
      e.hidden = document.hidden;
      if (e.hidden) sound.suspend();
      else { sound.resume(); e.last = performance.now(); }
    };
    document.addEventListener("visibilitychange", onVis);
    const onWheel = (ev) => {
      if (e.ui.screen !== "play" || e.ui.overlay) return;
      ev.preventDefault();
      const r = canvas.getBoundingClientRect();
      renderer.zoomAt(ev.clientX - r.left, ev.clientY - r.top, Math.exp(-ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0015)));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(e.raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("wheel", onWheel);
      sound.close();
      eng.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- events from the game ----------
  function handleEvents(g) {
    const e = eng.current, R = e.renderer, S = e.sound;
    const playing = e.ui.screen === "play";
    const evs = g.events;
    if (!evs.length) return;
    g.events = [];
    if (!playing) return;
    for (const v of evs) {
      const x = v.x + 0.5, y = v.y + 0.5;
      switch (v.k) {
        case "dig": case "raise": S.play(v.k); R.burst("dust", x, y, 3); break;
        case "build":
          if (!v.quiet) { S.play("build"); if (!g.lv.sandbox && TOOLS[v.tool]?.cost) R.floatText(x, y - 0.6, `-${TOOLS[v.tool].cost}`, "#ffe27a"); }
          R.burst("dust", x, y + 0.2, 10); R.burst("spark", x, y - 0.3, 6);
          break;
        case "toggle": S.play("toggle", { open: v.open }); if (v.open) R.burst("splash", x, y, 8); break;
        case "rock": S.play("rock"); showToast("Grey rock can't be dug"); break;
        case "broke": S.play("broke"); showToast("Not enough coins!"); break;
        case "blocked": S.play("blocked"); showToast("Can't build there"); break;
        case "flood": S.play("flood"); showToast("A house is flooding!", "bad"); break;
        case "washAway": S.play("washAway"); R.burst("debris", x, y, 14); R.burst("splash", x, y, 14); e.shake = 0.4; showToast("A house washed away!", "bad"); break;
        case "burnHouse": S.play("burnHouse"); R.burst("ember", x, y, 20); R.burst("smoke", x, y, 10); e.shake = 0.5; showToast("A house burned down!", "bad"); break;
        case "burn": R.burst("smoke", x, y, 8); showToast("Lava melted a sponge"); break;
        case "steam": R.burst("steam", x, y, 2); S.play("steam"); break;
        case "happy": S.play("happy"); R.burst("heart", v.x, v.y, 2); break;
        case "sad": S.play("sad"); break;
        case "grow": S.play("grow"); R.burst("dust", x, y, 12); R.burst("spark", x, y - 0.5, 10); showToast("A new family moved in!", "good"); break;
        case "lantern": S.play("lantern"); R.burst("spark", v.x + 0.7, v.y - 0.1, 6); break;
        case "erupt": S.play("erupt"); e.shake = 1.1; R.burst("ember", x, y, 30); R.burst("smoke", x, y, 12); showToast("The vent is erupting!", "bad"); break;
        case "thunder": S.play("thunder"); break;
        case "bridge": S.play("bridge"); showToast("The bridge holds!", "good"); break;
        case "undo": S.play("undo"); break;
        case "erase": S.play("erase"); R.burst("dust", x, y, 8); break;
        case "boop": S.play("boop"); break;
        case "sip": S.play("sip"); break;
        case "glug": S.play("glug"); break;
        case "win": onWin(g); break;
        case "fail": S.play("fail"); setTimeout(() => { if (eng.current?.game === g) setOverlay("lost"); }, 700); break;
        default: break;
      }
    }
    // goal completion chimes
    g.goals.forEach((q, k) => { if (q.done && !e.prevGoals[k] && g.state === "play") { S.play("goal"); } e.prevGoals[k] = q.done; });
    // storm arrival
    const active = g.world.clouds.filter((c) => c.active).length;
    if (active > e.prevClouds) { S.play("thunder"); showToast("Rain is coming!"); }
    e.prevClouds = active;
  }

  function onWin(g) {
    const e = eng.current;
    e.sound.play("win");
    const lv = g.lv;
    const prev = progress[lv.id];
    const stars = g.stars.map((s, k) => s || !!(prev && prev.stars[k]));
    const np = { ...progress, [lv.id]: { stars, best: Math.min(prev?.best ?? 1e9, Math.round(g.t)) } };
    setProgress(np); save("progress", np);
    setResult({ stars: g.stars, t: g.t, spent: g.spent, par: lv.par, bonus: lv.bonus?.text, firstClear: !prev });
    setStarAnim(0);
    setTimeout(() => { if (eng.current?.game === g) setOverlay("won"); }, 900);
  }

  // star reveal animation
  useEffect(() => {
    if (overlay !== "won" || !result) return;
    if (starAnim >= 3) return;
    const id = setTimeout(() => {
      const k = starAnim;
      if (result.stars[k]) eng.current?.sound.play("star", { n: k });
      setStarAnim(k + 1);
    }, starAnim === 0 ? 350 : 380);
    return () => clearTimeout(id);
  }, [overlay, starAnim, result]);

  function pushHud() {
    const e = eng.current;
    const g = e?.game;
    if (!g) return;
    const goals = g.goals.map((q) => ({ ...goalText(q, g), prog: q.prog, done: q.done }));
    setHud({
      coins: g.coins, budget: g.lv.budget, spent: g.spent, par: g.lv.par, goals, t: g.t,
      dayFrac: g.t / g.dayLength, timeLimit: g.lv.fail?.timeLimit, happy: g.happyCount ?? g.puds.filter((p) => p.happy).length,
      total: g.puds.filter((p) => p.state !== "leave").length, canUndo: g.undoStack.length > 0, lost: g.lost, state: g.state,
    });
  }

  // ---------- starting things ----------
  function startGame(lv, opts = {}) {
    const e = eng.current;
    e.sound.ensure();
    const g = new Game(lv, opts);
    e.game = g;
    e.acc = 0;
    e.prevGoals = [];
    e.prevClouds = 0;
    e.action = null; e.link = null;
    e.ui.screen = "play";
    setScreen("play");
    setLevelId(lv.id);
    setPaused(false); e.ui.paused = false;
    setSpeed(1);
    setCard(null);
    setResult(null);
    e.resize();
    e.renderer.setGame(g);
    const first = lv.sandbox ? "dig" : lv.tools?.[0] || "hand";
    setToolState(first);
    setTip(null);
    if (!lv.sandbox) { setOverlay("intro"); e.ui.overlay = "intro"; }
    else setOverlay(null);
    pushHud();
    // refit once the HUD has rendered and its real size is known
    setTimeout(() => { if (eng.current?.game === g) eng.current.resize(); }, 80);
  }
  const playLevel = (id) => { const lv = LEVELS[levelIndex(id)]; if (lv) startGame(lv); };
  const restart = () => {
    const g = eng.current.game;
    if (g.lv.sandbox) return;
    eng.current.sound.play("click");
    startGame(g.lv);
    setOverlay(null); eng.current.ui.overlay = null;
  };
  const toMap = () => {
    const e = eng.current;
    e.sound.ensure(); e.sound.play("click");
    setOverlay(null);
    e.ui.screen = "map";
    setScreen("map");
    if (e.game !== e.titleGame) { e.game = e.titleGame; e.resize(); e.renderer.setGame(e.titleGame); }
  };
  const toTitle = () => {
    const e = eng.current;
    e.sound.play("click");
    setOverlay(null);
    e.ui.screen = "title";
    setScreen("title");
    if (e.game !== e.titleGame) { e.game = e.titleGame; e.resize(); e.renderer.setGame(e.titleGame); }
  };
  const startSandbox = (mode = "saved") => {
    const saved = load("sandbox", null);
    if (mode === "saved" && saved) startGame(sandboxLevel(), { map: saved });
    else if (mode === "new") startGame(randomSandbox());
    else startGame(sandboxLevel());
  };
  const nextLevel = () => {
    const i = levelIndex(levelId);
    if (i >= 0 && i < LEVELS.length - 1) { eng.current.sound.play("click"); playLevel(LEVELS[i + 1].id); }
    else toMap();
  };

  const unlocked = (i) => i === 0 || !!progress[LEVELS[i - 1].id];
  const sandboxOpen = !!progress.m4;
  const totalStars = Object.values(progress).reduce((s, p) => s + p.stars.filter(Boolean).length, 0);

  // ---------- settings ----------
  const updateSettings = (patch) => {
    const ns = { ...settings, ...patch };
    setSettings(ns); save("settings", ns);
    const e = eng.current;
    e.sound.ensure();
    if ("sound" in patch) e.sound.setSfx(ns.sound);
    if ("music" in patch) e.sound.setMusic(ns.music);
    if ("quality" in patch) { e.renderer.setQuality(ns.quality); e.resize(); }
    e.sound.play("click");
  };

  // ---------- input ----------
  const toolsList = () => {
    const g = eng.current?.game;
    if (!g || screen !== "play") return [];
    return g.lv.sandbox ? SANDBOX_TOOLS : ["hand", ...(g.lv.tools || [])];
  };

  const cellOf = (wx, wy) => ({ x: Math.floor(wx), y: Math.floor(wy) });
  const lineCells = (x0, y0, x1, y1) => {
    const out = [];
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let s = 1; s <= n; s++) out.push([Math.round(x0 + ((x1 - x0) * s) / n), Math.round(y0 + ((y1 - y0) * s) / n)]);
    return out;
  };

  const onPointerDown = (ev) => {
    const e = eng.current;
    if (!e) return;
    e.sound.ensure();
    if (e.ui.screen !== "play" || e.ui.overlay) return;
    const r = canvasRef.current.getBoundingClientRect();
    const sx = ev.clientX - r.left, sy = ev.clientY - r.top;
    try { canvasRef.current.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    e.ptrs.set(ev.pointerId, { x: sx, y: sy });
    const g = e.game, R = e.renderer;
    if (e.ptrs.size === 2) {
      // switch to pinch / two-finger pan
      if (e.action?.kind === "stroke") g.endStroke();
      e.action = null; e.link = null;
      const [p1, p2] = [...e.ptrs.values()];
      e.gesture = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), mx: (p1.x + p2.x) / 2, my: (p1.y + p2.y) / 2 };
      return;
    }
    if (e.ptrs.size > 2) return;
    const w = R.toWorld(sx, sy);
    e.hover = w;
    const c = cellOf(w.x, w.y);
    const t = e.ui.tool;
    if (ev.button === 1 || ev.button === 2 || t === "hand") {
      e.action = { kind: "pan", sx, sy, lx: sx, ly: sy, moved: false, tap: t === "hand" && ev.button === 0 };
    } else if (t === "dig" || t === "raise") {
      g.beginStroke(t);
      g.dab(t, c.x, c.y);
      e.action = { kind: "stroke", tool: t, cx: c.x, cy: c.y, hold: 0 };
    } else if (TOOLS[t]?.link) {
      e.action = { kind: "link", ax: c.x, ay: c.y };
      const v = g.linkValid(t, c.x, c.y, c.x, c.y);
      e.link = { ax: c.x, ay: c.y, bx: c.x, by: c.y, ok: false, cost: v.cost, why: "Drag to the other end" };
    } else {
      e.action = { kind: "place", sx, sy, moved: false };
    }
  };

  const onPointerMove = (ev) => {
    const e = eng.current;
    if (!e || e.ui.screen !== "play") return;
    const r = canvasRef.current.getBoundingClientRect();
    const sx = ev.clientX - r.left, sy = ev.clientY - r.top;
    const R = e.renderer, g = e.game;
    if (e.ptrs.has(ev.pointerId)) e.ptrs.set(ev.pointerId, { x: sx, y: sy });
    if (e.gesture && e.ptrs.size >= 2) {
      const [p1, p2] = [...e.ptrs.values()];
      const d = Math.hypot(p1.x - p2.x, p1.y - p2.y), mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      R.cam.x -= (mx - e.gesture.mx) / R.cam.z; R.cam.y -= (my - e.gesture.my) / R.cam.z;
      if (e.gesture.d > 10) R.zoomAt(mx, my, d / e.gesture.d);
      R.clampCam();
      e.gesture = { d, mx, my };
      return;
    }
    const w = R.toWorld(sx, sy);
    if (ev.pointerType === "mouse" || e.ptrs.size) e.hover = w;
    const a = e.action;
    if (!a) return;
    const c = cellOf(w.x, w.y);
    if (a.kind === "pan") {
      if (Math.hypot(sx - a.sx, sy - a.sy) > 7) a.moved = true;
      if (a.moved) { R.cam.x -= (sx - a.lx) / R.cam.z; R.cam.y -= (sy - a.ly) / R.cam.z; R.clampCam(); }
      a.lx = sx; a.ly = sy;
    } else if (a.kind === "stroke") {
      if (c.x !== a.cx || c.y !== a.cy) {
        for (const [x, y] of lineCells(a.cx, a.cy, c.x, c.y)) g.dab(a.tool, x, y);
        a.cx = c.x; a.cy = c.y; a.hold = 0;
      }
    } else if (a.kind === "link") {
      const v = g.linkValid(e.ui.tool, a.ax, a.ay, c.x, c.y);
      e.link = { ax: a.ax, ay: a.ay, bx: c.x, by: c.y, ok: v.ok, cost: v.cost, why: v.why };
    } else if (a.kind === "place") {
      if (Math.hypot(sx - a.sx, sy - a.sy) > 12) a.moved = true;
    }
  };

  const onPointerUp = (ev) => {
    const e = eng.current;
    if (!e) return;
    e.ptrs.delete(ev.pointerId);
    if (e.gesture) { if (e.ptrs.size < 2) e.gesture = null; e.action = null; return; }
    const a = e.action;
    e.action = null;
    if (!a || e.ui.screen !== "play") return;
    const g = e.game, R = e.renderer;
    const r = canvasRef.current.getBoundingClientRect();
    const w = R.toWorld(ev.clientX - r.left, ev.clientY - r.top);
    const c = cellOf(w.x, w.y);
    if (a.kind === "stroke") g.endStroke();
    else if (a.kind === "link") {
      e.link = null;
      if (c.x !== a.ax || c.y !== a.ay) g.placeLink(e.ui.tool, a.ax, a.ay, c.x, c.y);
    } else if (a.kind === "place" && !a.moved) {
      g.placeAt(e.ui.tool, c.x, c.y);
    } else if (a.kind === "pan" && !a.moved && a.tap) {
      const res = g.tapAt(w.x, w.y);
      if (res?.pud) setCard(res.pud.id);
      else if (!res) setCard(null);
    }
    if (ev.pointerType !== "mouse") e.hover = null;
  };

  const doUndo = () => { const g = eng.current?.game; if (g && g.undo()) pushHud(); };
  const togglePause = () => { setPaused((p) => { eng.current.ui.paused = !p; return !p; }); eng.current.sound.play("click"); };
  const setSpd = (s) => { setSpeed(s); setPaused(false); eng.current.ui.paused = false; eng.current.ui.speed = s; eng.current.sound.play("click"); };

  // keyboard
  useEffect(() => {
    const dirs = { ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right", ArrowUp: "up", w: "up", W: "up", ArrowDown: "down", s: "down", S: "down" };
    const down = (ev) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const tg = ev.target;
      if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.isContentEditable)) return;
      const e = eng.current;
      if (!e || e.ui.screen !== "play") return;
      if (ev.key === "Escape") {
        if (e.ui.overlay === "pause" || e.ui.overlay === "settings") setOverlay(null);
        else if (e.ui.overlay === "intro") setOverlay(null);
        else if (!e.ui.overlay) setOverlay("pause");
        return;
      }
      if (e.ui.overlay) { if (ev.key === "Enter" && e.ui.overlay === "intro") setOverlay(null); return; }
      if (dirs[ev.key]) { e.keys.add(dirs[ev.key]); if (ev.key.startsWith("Arrow")) ev.preventDefault(); return; }
      if (ev.key === " ") { ev.preventDefault(); togglePause(); return; }
      if (ev.key >= "1" && ev.key <= "9") {
        const list = e.game.lv.sandbox ? SANDBOX_TOOLS : ["hand", ...(e.game.lv.tools || [])];
        const t = list[+ev.key - 1];
        if (t) setTool(t);
        return;
      }
      if (ev.key === "z" || ev.key === "Z" || ev.key === "u" || ev.key === "U" || ev.key === "Backspace") { if (ev.key === "Backspace") ev.preventDefault(); doUndo(); return; }
      if (ev.key === "+" || ev.key === "=") e.renderer.zoomAt(e.renderer.w / 2, e.renderer.h / 2, 1.2);
      if (ev.key === "-" || ev.key === "_") e.renderer.zoomAt(e.renderer.w / 2, e.renderer.h / 2, 1 / 1.2);
      if (ev.key === "f" || ev.key === "F") e.renderer.fit();
    };
    const up = (ev) => { const e = eng.current; if (e && dirs[ev.key]) e.keys.delete(dirs[ev.key]); };
    const blur = () => eng.current?.keys.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tips]);

  // pause menu also pauses the clock (overlay already stops ticks)
  useEffect(() => { if (eng.current) eng.current.ui.overlay = overlay; }, [overlay]);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 2300); return () => clearTimeout(id); }, [toast]);

  // test hook for automated play-testing; inert unless the page opts in
  if (typeof window !== "undefined" && window.__pkTest) {
    window.__pk = { get e() { return eng.current; }, playLevel, startSandbox, setOverlay, toMap, toTitle, setTool, setSpd, pushHud };
  }

  // ---------- render ----------
  const g = eng.current?.game;
  const lv = screen === "play" && g ? g.lv : null;
  const list = toolsList();
  const pud = card && g ? g.puds.find((p) => p.id === card) : null;
  const sandbox = !!lv?.sandbox;

  return (
    <div ref={rootRef} className="pk" style={{ flex: 1, minHeight: 0, position: "relative" }} onContextMenu={(ev) => ev.preventDefault()}>
      <style>{CSS}</style>
      <canvas ref={canvasRef} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onPointerLeave={(ev) => { if (ev.pointerType === "mouse" && eng.current && !eng.current.action) eng.current.hover = null; }} />
      <div className="pk-vig" />

      {screen === "title" && (
        <div className="pk-title">
          <h1 className="pk-logo" aria-label="Puddle Kingdom">
            <span className="w1">Puddle</span>
            <span className="w2" style={{ animationDelay: "-1.3s" }}>Kingdom</span>
          </h1>
          <div className="pk-sub">Shape the land. Guide the water. Keep the puddlings happy.</div>
          <div className="pk-col">
            <button className="pk-btn big pink" onClick={toMap}><Icon name="play" size={22} /> Play</button>
            <button className="pk-btn big" disabled={!sandboxOpen} onClick={() => { startSandbox(hasSave ? "saved" : "default"); }}>
              {sandboxOpen ? <Icon name="spring" size={22} /> : <Icon name="lock" size={22} />} Sandbox
            </button>
            {!sandboxOpen && <div className="pk-lockline">Clear level 4 to unlock the sandbox</div>}
            <button className="pk-btn" onClick={() => { eng.current.sound.ensure(); setOverlay("settings"); }}><Icon name="menu" size={18} /> Settings</button>
          </div>
        </div>
      )}

      {screen === "map" && (
        <div className="pk-map">
          <div className="pk-maphead">
            <button className="pk-btn round" onClick={toTitle} aria-label="Back"><Icon name="back" /></button>
            <h2>Choose a level</h2>
            <div className="pk-panel pk-total"><Icon name="star" color="#ffd45e" size={22} /> {totalStars} / {LEVELS.length * 3}</div>
          </div>
          <div className="pk-regions">
            {REGIONS.map((rg, ri) => {
              const levels = LEVELS.filter((l) => l.region === ri);
              const regionOpen = unlocked(levelIndex(levels[0].id));
              const pos = levels.map((_, k) => {
                const row = Math.floor(k / 4), col = k % 4;
                const cx = row % 2 === 0 ? col : 3 - col;
                return { x: 12 + cx * 25.3, y: 22 + row * 52 + (col % 2) * 12 };
              });
              const path = pos.map((p, k) => (k === 0 ? `M${p.x},${p.y}` : `Q${(pos[k - 1].x + p.x) / 2},${(pos[k - 1].y + p.y) / 2 + (k % 2 ? -14 : 14)} ${p.x},${p.y}`)).join(" ");
              return (
                <div key={rg.id} className={`pk-panel pk-region r${ri}`}>
                  <h3>{rg.name}</h3>
                  <div className="blurb">{rg.blurb}</div>
                  <div className="pk-nodes">
                    <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                      <path d={path} fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="3.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 9 }} />
                      <path d={path} fill="none" stroke={ri ? "#f2a28a" : "#8fd0a8"} strokeWidth="2" strokeDasharray="2 3" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 4 }} />
                    </svg>
                    {levels.map((l, k) => {
                      const i = levelIndex(l.id);
                      const open = unlocked(i);
                      const pr = progress[l.id];
                      const isNext = open && !pr;
                      return (
                        <button key={l.id} className={`pk-node r${ri} ${open ? "" : "lock"} ${isNext ? "next" : ""}`} style={{ left: `${pos[k].x}%`, top: `${pos[k].y}%` }}
                          disabled={!open} onClick={() => playLevel(l.id)} aria-label={`Level ${i + 1}: ${l.name}`}>
                          {open ? i + 1 : <Icon name="lock" size={24} />}
                          <span className="nm">{l.name}</span>
                          {open && (
                            <span className="st">
                              {[0, 1, 2].map((s) => <Icon key={s} name="star" size={15} color={pr?.stars[s] ? "#ffd45e" : "#efe9f5"} />)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {!regionOpen && <div className="locked"><Icon name="lock" size={34} /> Finish the Meadow to sail here</div>}
                </div>
              );
            })}
          </div>
          <div className="pk-panel pk-sandcard">
            <Icon name="spring" size={40} />
            <div>
              <b>Sandbox</b>
              <div className="pk-small">{sandboxOpen ? "Free terrain, every tool, place springs, hives and vents. One map can be saved." : "Clear level 4 to unlock."}</div>
            </div>
            <button className="pk-btn sky" disabled={!sandboxOpen} onClick={() => startSandbox(hasSave ? "saved" : "default")}>{hasSave ? "Open saved map" : "Open"}</button>
            <button className="pk-btn" disabled={!sandboxOpen} onClick={() => startSandbox("new")}>New random map</button>
          </div>
        </div>
      )}

      {screen === "play" && hud && lv && (
        <>
          <div className="pk-top">
            <div className="pk-panel pk-goal">
              <h3>{!sandbox && <span className="lv">{levelIndex(lv.id) + 1}</span>}{lv.name}</h3>
              {sandbox ? (
                <>
                  <div className="pk-g"><Icon name="heart" size={18} /><span className="txt">{hud.happy} of {hud.total} puddlings happy</span></div>
                  <div className="pk-row" style={{ justifyContent: "flex-start", marginTop: 6, flexWrap: "nowrap", gap: 4 }}>
                    <button className="pk-btn sq" title="Save map" onClick={() => { save("sandbox", eng.current.game.exportMap()); setHasSave(true); showToast("Map saved", "good"); eng.current.sound.play("goal"); }}><Icon name="save" size={20} /></button>
                    <button className="pk-btn sq" title="Load saved map" disabled={!hasSave} onClick={() => startSandbox("saved")}><Icon name="load" size={20} /></button>
                    <button className="pk-btn sq" title="New random map" onClick={() => startSandbox("new")}><Icon name="newmap" size={20} /></button>
                    <button className="pk-btn sq" title="Drain all liquid" onClick={() => { const w = eng.current.game.world; for (let i = 0; i < w.N; i++) if (!w.sea[i]) w.clearCell(i); eng.current.sound.play("splash"); }}><Icon name="drain" size={20} /></button>
                  </div>
                </>
              ) : (
                <>
                  {hud.goals.map((q, k) => (
                    <div key={k} className={`pk-g ${q.done ? "done" : ""}`}>
                      <Icon name={q.done ? "star" : q.icon} size={18} color="#ffd45e" />
                      <div className="txt">{q.text}{q.sub && <span className="pk-small"> · {q.sub}</span>}<div className="pk-bar"><i style={{ width: `${Math.round(q.prog * 100)}%` }} /></div></div>
                    </div>
                  ))}
                  {failTexts(lv).map((t) => <div key={t} className="pk-warn"><Icon name="shield" size={14} /> {t}{t.includes("sunset") && hud.timeLimit ? ` (${Math.max(0, Math.ceil(hud.timeLimit - hud.t))}s)` : ""}</div>)}
                </>
              )}
            </div>
            <div className="pk-right">
              <div className="pk-row">
                {!sandbox && (
                  <div className="pk-panel pk-coins" title={`Par: ${hud.par} coins for the second star`}>
                    <Icon name="coin" size={24} /> {hud.coins}
                    <span className="par">par {hud.par} · used {hud.spent}</span>
                  </div>
                )}
                <button className="pk-btn sq" title="Undo (Z)" disabled={!hud.canUndo} onClick={doUndo}><Icon name="undo" size={22} /></button>
                <button className="pk-btn sq" title="Menu (Esc)" onClick={() => { eng.current.sound.play("click"); setOverlay("pause"); }}><Icon name="menu" size={22} /></button>
              </div>
              <div className="pk-row">
                <div className="pk-panel pk-speed">
                  <button className={paused ? "on" : ""} title="Pause simulation (Space)" onClick={togglePause}><Icon name={paused ? "play" : "pause"} size={18} /></button>
                  {[1, 2, 4].map((s) => <button key={s} className={!paused && speed === s ? "on" : ""} onClick={() => setSpd(s)}>{s}x</button>)}
                </div>
                {!sandbox && (
                  <div className="pk-panel pk-dial" title="Time of day">
                    <Icon name="sun" size={18} style={{ transform: `rotate(${hud.dayFrac * 180}deg)` }} />
                    {hud.dayFrac < 0.7 ? "Day" : hud.dayFrac < 1 ? "Dusk" : "Night"}
                  </div>
                )}
              </div>
            </div>
          </div>

          {toast && <div key={toast.id} className="pk-panel pk-toast" style={{ color: toast.kind === "bad" ? "#c84f78" : toast.kind === "good" ? "#3f8a55" : undefined }}>{toast.text}</div>}

          {pud && (
            <div className="pk-panel pk-card">
              <h4>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 16, height: 16, borderRadius: "50%", background: `hsl(${pud.hue},70%,68%)`, display: "inline-block", boxShadow: "inset -2px -3px 0 rgba(0,0,0,0.12)" }} />
                  {pud.name}
                </span>
                <button className="pk-btn sq" style={{ width: 30, height: 30, borderRadius: 10 }} onClick={() => setCard(null)} aria-label="Close"><Icon name="close" size={16} /></button>
              </h4>
              <div className="mood">{MOOD_LINE[pud.mood] || pud.mood}</div>
              <div className="pk-need"><Icon name="drop" size={16} /> Water<div className="pk-bar"><i style={{ width: `${pud.thirst * 100}%` }} /></div></div>
              {g.needs.hunger && <div className="pk-need"><Icon name="honey" size={16} /> Honey<div className="pk-bar"><i style={{ width: `${pud.hunger * 100}%` }} /></div></div>}
              <div className="pk-small">{pud.home ? (pud.home.soggy ? "Home: flooding!" : pud.home.hot ? "Home: too hot" : "Home: cosy and dry") : "Home: gone"}</div>
            </div>
          )}

          {tip && TOOLS[tip] && (
            <div className="pk-panel pk-tip">
              <Icon name={tip} size={40} />
              <div style={{ flex: 1 }}>
                <b>{TOOLS[tip].name}</b>
                <p>{TOOLS[tip].desc}</p>
                <button className="pk-btn mint" style={{ padding: "6px 14px", fontSize: 14 }} onClick={dismissTip}>Got it</button>
              </div>
            </div>
          )}

          <div className="pk-panel pk-tools" role="toolbar">
            {list.map((t, k) => {
              const T = TOOLS[t];
              const cost = sandbox ? 0 : T.cost;
              return (
                <button key={t} className={`pk-tool ${tool === t ? "on" : ""} ${!tips[t] && t !== "hand" ? "new" : ""}`} onClick={() => setTool(t)} title={`${T.name}${k < 9 ? ` (${k + 1})` : ""}`}>
                  {k < 9 && <span className="key">{k + 1}</span>}
                  <Icon name={t} size={30} />
                  <span className="nm">{T.name}</span>
                  {cost > 0 ? <span className="cost"><Icon name="coin" size={11} />{T.link ? `${cost}+` : cost}</span> : <span className="cost" style={{ color: "#9a8fb0" }}>{t === "hand" ? "look" : "free"}</span>}
                </button>
              );
            })}
          </div>
        </>
      )}

      {overlay === "intro" && lv && (
        <div className="pk-modal">
          <div className="pk-panel pk-dialog">
            <div className="kicker">{REGIONS[lv.region].name} · Level {levelIndex(lv.id) + 1}</div>
            <h2>{lv.name}</h2>
            <p>{lv.intro}</p>
            <div className="pk-goals-list">
              {lv.goals.map((q, k) => { const gt = goalText(q, null); return <div key={k}><Icon name={gt.icon} size={22} /> {gt.text}</div>; })}
              {failTexts(lv).map((t) => <div key={t} style={{ background: "rgba(255,143,163,0.16)" }}><Icon name="shield" size={22} /> {t}</div>)}
            </div>
            <div className="hint"><Icon name="star" size={20} color="#ffd45e" /><span>{lv.hint}</span></div>
            <div className="pk-toolchips">
              {(lv.tools || []).map((t) => <span key={t} className="pk-chip"><Icon name={t} size={18} />{TOOLS[t].name}</span>)}
            </div>
            <div className="pk-small" style={{ marginTop: 10 }}>
              Stars: finish · spend at most {lv.par} coins · {lv.bonus?.text}
            </div>
            <div className="btns">
              <button className="pk-btn big pink" onClick={() => { eng.current.sound.play("click"); setOverlay(null); }}>Let's go!</button>
            </div>
          </div>
        </div>
      )}

      {overlay === "pause" && (
        <div className="pk-modal" onClick={(ev) => { if (ev.target === ev.currentTarget) setOverlay(null); }}>
          <div className="pk-panel pk-dialog">
            <div className="kicker">Paused</div>
            <h2>{lv?.name || "Puddle Kingdom"}</h2>
            <div className="pk-col" style={{ marginTop: 14 }}>
              <button className="pk-btn big pink" onClick={() => { eng.current.sound.play("click"); setOverlay(null); }}><Icon name="play" size={20} /> Resume</button>
              {!sandbox && <button className="pk-btn big" onClick={restart}><Icon name="restart" size={20} /> Restart level</button>}
              <button className="pk-btn big" onClick={toMap}><Icon name="flag" size={20} /> Level map</button>
              <button className="pk-btn" onClick={() => setOverlay("settings")}><Icon name="menu" size={18} /> Settings</button>
              <button className="pk-btn" onClick={toTitle}><Icon name="back" size={18} /> Title screen</button>
            </div>
            <div className="pk-small" style={{ marginTop: 14, lineHeight: 1.5 }}>
              Drag to use a tool · right-drag, WASD or two fingers to move · wheel or pinch to zoom · 1-9 pick tools · Space pauses · Z undoes
            </div>
          </div>
        </div>
      )}

      {overlay === "settings" && (
        <div className="pk-modal" onClick={(ev) => { if (ev.target === ev.currentTarget) setOverlay(screen === "play" ? "pause" : null); }}>
          <div className="pk-panel pk-dialog">
            <h2>Settings</h2>
            <div className="pk-set">
              <label><span style={{ display: "flex", gap: 8, alignItems: "center" }}><Icon name="sound" /> Sound effects</span><button className={`pk-switch ${settings.sound ? "on" : ""}`} onClick={() => updateSettings({ sound: !settings.sound })} aria-label="Sound" /></label>
              <label><span style={{ display: "flex", gap: 8, alignItems: "center" }}><Icon name="music" /> Music</span><button className={`pk-switch ${settings.music ? "on" : ""}`} onClick={() => updateSettings({ music: !settings.music })} aria-label="Music" /></label>
              <label><span>Quality</span>
                <span className="pk-seg">{["low", "medium", "high"].map((q) => <button key={q} className={settings.quality === q ? "on" : ""} onClick={() => updateSettings({ quality: q })}>{q}</button>)}</span>
              </label>
            </div>
            <div className="btns"><button className="pk-btn mint" onClick={() => setOverlay(screen === "play" ? "pause" : null)}>Done</button></div>
          </div>
        </div>
      )}

      {overlay === "won" && result && lv && (
        <div className="pk-modal">
          <div className="pk-panel pk-dialog">
            <div className="kicker">Level complete</div>
            <h2>{lv.name}</h2>
            <div className="pk-stars">
              {[0, 1, 2].map((k) => <span key={k} className={`s ${k === 1 ? "mid" : ""} ${starAnim > k && result.stars[k] ? "got" : ""}`}><Icon name="star" size={k === 1 ? 64 : 52} color="currentColor" /></span>)}
            </div>
            <div className="pk-checks">
              <div className="ok"><Icon name="star" size={18} color="#ffd45e" /> Goal reached in {Math.round(result.t)}s</div>
              <div className={result.stars[1] ? "ok" : "no"}><Icon name="star" size={18} color={result.stars[1] ? "#ffd45e" : "#e6e0ee"} /> Spent {result.spent} coins (par {result.par})</div>
              <div className={result.stars[2] ? "ok" : "no"}><Icon name="star" size={18} color={result.stars[2] ? "#ffd45e" : "#e6e0ee"} /> {result.bonus}</div>
            </div>
            {lv.id === "m4" && result.firstClear && <p style={{ color: "#3f8a55" }}>The Sandbox is now open!</p>}
            {lv.id === "m8" && result.firstClear && <p style={{ color: "#c84f78" }}>New region: the Volcano Isles!</p>}
            <div className="btns">
              {levelIndex(lv.id) < LEVELS.length - 1 ? <button className="pk-btn big pink" onClick={nextLevel}>Next level</button> : <button className="pk-btn big pink" onClick={toMap}>You did it!</button>}
              <button className="pk-btn" onClick={restart}><Icon name="restart" size={18} /> Replay</button>
              <button className="pk-btn" onClick={toMap}><Icon name="flag" size={18} /> Levels</button>
            </div>
          </div>
        </div>
      )}

      {overlay === "lost" && lv && (
        <div className="pk-modal">
          <div className="pk-panel pk-dialog">
            <div className="kicker">Oh no</div>
            <h2>{g?.failReason || "Not this time"}</h2>
            <p>Every puddle teaches something. Try a different shape for the land.</p>
            <div className="hint"><Icon name="star" size={20} color="#ffd45e" /><span>{lv.hint}</span></div>
            <div className="btns">
              <button className="pk-btn big pink" onClick={restart}><Icon name="restart" size={20} /> Try again</button>
              <button className="pk-btn" onClick={toMap}><Icon name="flag" size={18} /> Levels</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
