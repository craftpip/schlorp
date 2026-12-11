import { useCallback, useEffect, useRef, useState } from "react";
import { THINGS, MONSTERS, SNACKS, STAGES, UPGRADES, ACHIEVEMENTS, GRADE_TEXT, CREATURE_NAME } from "./data.js";
import {
  newSave, createGame, step, setWorldWidth, pickOption, grab, finishDay, applyEvolution, buyUpgrade,
  allJournalIds, TIPS, WORLD_H, buildGeo,
} from "./game.js";
import {
  computeLayout, drawStomach, drawHud, drawOutside, drawTitleScene, drawEvolveScene, drawUpgradeIcon,
} from "./render.js";
import { drawThing, drawSnack, drawMonster, drawCreature } from "./art.js";
import { createAudio } from "./audio.js";

// Gut Feeling: you are a little blob living inside the stomach of Bellow, a
// big lovable creature. Bellow picks snacks outside; you deal with whatever
// falls in: push food into the acid pool, spit out poison, slurp coins, bonk
// parasites. Grow Bellow through four stages and upgrade its organs.

const SAVE_KEY = "schlorp_gut_save";
const SOUND_KEY = "schlorp_gut_sound";
const MUSIC_KEY = "schlorp_gut_music";

function loadSave() {
  const base = newSave();
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (raw && raw.v === 1) {
      return { ...base, ...raw, upgrades: { ...base.upgrades, ...raw.upgrades }, stats: { ...base.stats, ...raw.stats }, seen: raw.seen || {}, ach: raw.ach || {} };
    }
  } catch { /* ignore */ }
  return base;
}
function writeSave(s) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch { /* ignore */ } }
function loadFlag(k) { try { return localStorage.getItem(k) !== "0"; } catch { return true; } }
function saveFlag(k, v) { try { localStorage.setItem(k, v ? "1" : "0"); } catch { /* ignore */ } }

const KEYMAP = { ArrowLeft: "l", a: "l", A: "l", ArrowRight: "r", d: "r", D: "r", ArrowUp: "u", w: "u", W: "u", ArrowDown: "d", s: "d", S: "d" };

// ------------------------------------------------------------ small icon
function Icon({ kind, id, size = 56, dim = false, t = 0 }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    c.width = Math.round(size * dpr); c.height = Math.round(size * dpr);
    const ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.translate(size / 2, size / 2);
    const r = size * 0.36;
    if (kind === "thing") drawThing(ctx, id, r, t);
    else if (kind === "snack") drawSnack(ctx, id, r, t);
    else if (kind === "upgrade") drawUpgradeIcon(ctx, id, r, t);
    else if (kind === "monster") drawMonster(ctx, { kind: id, x: 0, y: 0, r: r * 0.85, dir: 0, stun: 0, charge: 0, seed: 1, chew: 0 }, t);
    else if (kind === "creature") drawCreature(ctx, id, size * 0.3, { t, mood: "happy" });
    if (dim) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = "#5b2148"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.globalCompositeOperation = "source-over";
    }
  }, [kind, id, size, dim, t]);
  return <canvas ref={ref} style={{ width: size, height: size, display: "block", flex: "none" }} />;
}

function SvgIcon({ name }) {
  const p = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round" };
  if (name === "pause") return <svg {...p}><path d="M8 5v14M16 5v14" /></svg>;
  if (name === "sound") return <svg {...p}><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" /><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12" /></svg>;
  if (name === "mute") return <svg {...p}><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" /><path d="M17 9l5 6M22 9l-5 6" /></svg>;
  if (name === "trophy") return <svg {...p}><path d="M8 4h8v5a4 4 0 01-8 0V4zM8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8 20h8" /></svg>;
  return null;
}

const CSS = `
.gf-root{font-family:ui-rounded,'SF Pro Rounded','Nunito',system-ui,-apple-system,'Segoe UI',sans-serif;color:#3b0d2e;user-select:none;-webkit-user-select:none;overflow:hidden;background:#1a0414;-webkit-tap-highlight-color:transparent}
.gf-root canvas.gf-main{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.gf-ov{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto;background:rgba(26,4,20,.5);animation:gf-fade .25s ease-out}
.gf-panel{background:linear-gradient(#fff7fa,#fbd5e7);border:3px solid #3b0d2e;border-radius:22px;box-shadow:0 7px 0 #3b0d2e,0 22px 50px rgba(0,0,0,.45);padding:18px 18px 16px;width:100%;max-width:560px;max-height:100%;overflow:auto;animation:gf-pop .35s cubic-bezier(.3,1.6,.5,1)}
.gf-h{font-weight:900;font-size:26px;margin:0 0 4px;letter-spacing:-.01em}
.gf-sub{font-weight:700;opacity:.72;font-size:14px;margin:0 0 12px}
.gf-btn{font:inherit;font-weight:900;font-size:16px;padding:11px 18px;border:3px solid #3b0d2e;border-radius:15px;background:linear-gradient(#7ff5df,#14b8a6);color:#3b0d2e;box-shadow:0 4px 0 #3b0d2e;cursor:pointer;transition:transform .08s,box-shadow .08s,filter .15s;white-space:nowrap}
.gf-btn:hover{filter:brightness(1.07)}
.gf-btn:active{transform:translateY(3px);box-shadow:0 1px 0 #3b0d2e}
.gf-btn:disabled{filter:grayscale(.8) opacity(.6);cursor:default}
.gf-btn.pink{background:linear-gradient(#fbb6da,#ec4899)}
.gf-btn.gold{background:linear-gradient(#fef08a,#f59e0b)}
.gf-btn.ghost{background:#fff}
.gf-btn.big{font-size:21px;padding:14px 30px;border-radius:18px}
.gf-btn.sm{font-size:13px;padding:7px 11px;border-radius:11px;box-shadow:0 3px 0 #3b0d2e}
.gf-row{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.gf-round{position:absolute;width:36px;height:36px;border-radius:50%;border:2.5px solid #3b0d2e;background:linear-gradient(#fff,#fbcfe8);color:#3b0d2e;display:grid;place-items:center;box-shadow:0 3px 0 #3b0d2e;cursor:pointer;padding:0}
.gf-round:active{transform:translateY(2px);box-shadow:0 1px 0 #3b0d2e}
.gf-logo{font-weight:900;font-size:clamp(44px,11vmin,108px);line-height:.95;color:#ffd6e7;letter-spacing:-.02em;text-align:center;filter:drop-shadow(0 5px 0 #3b0d2e) drop-shadow(0 10px 18px rgba(0,0,0,.35));-webkit-text-stroke:clamp(2px,.6vmin,4px) #3b0d2e;paint-order:stroke fill}
.gf-logo span{display:inline-block;animation:gf-bob 1.6s ease-in-out infinite}
.gf-logo .g2{color:#7ff5df}
.gf-tip{position:absolute;left:50%;transform:translateX(-50%);max-width:min(92%,520px);background:#fffbeb;border:3px solid #3b0d2e;border-radius:16px;box-shadow:0 4px 0 #3b0d2e;padding:7px 12px;font-weight:800;font-size:clamp(12px,1.2vmin + 6px,14px);line-height:1.3;text-align:center;pointer-events:none;opacity:.94;animation:gf-pop .4s cubic-bezier(.3,1.6,.5,1)}
.gf-toasts{position:absolute;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none;z-index:5}
.gf-toast{background:#3b0d2e;color:#fde68a;border:2.5px solid #fde68a;border-radius:14px;padding:7px 12px;font-weight:900;font-size:13px;display:flex;gap:8px;align-items:center;box-shadow:0 6px 20px rgba(0,0,0,.4);animation:gf-drop .45s cubic-bezier(.3,1.6,.5,1)}
.gf-toast small{display:block;color:#fce7f3;font-weight:700;opacity:.85}
.gf-grab{position:absolute;width:86px;height:86px;border-radius:50%;border:3px solid #3b0d2e;background:radial-gradient(circle at 35% 30%,#d6fff6,#2dd4bf 60%,#0d9488);color:#3b0d2e;font-weight:900;font-size:15px;box-shadow:0 5px 0 #3b0d2e;touch-action:none;opacity:.92}
.gf-grab:active{transform:translateY(3px);box-shadow:0 2px 0 #3b0d2e}
.gf-banner{position:absolute;left:0;right:0;text-align:center;font-weight:900;font-size:clamp(34px,9vmin,80px);color:#fde68a;-webkit-text-stroke:3px #3b0d2e;paint-order:stroke fill;filter:drop-shadow(0 6px 0 #3b0d2e);pointer-events:none;animation:gf-pop .5s cubic-bezier(.3,1.6,.5,1)}
.gf-grid{display:grid;gap:8px}
.gf-card{background:#fff;border:2.5px solid #3b0d2e;border-radius:14px;padding:8px;display:flex;flex-direction:column;align-items:center;gap:3px;cursor:pointer;font-weight:800;font-size:11.5px;text-align:center;line-height:1.15;box-shadow:0 3px 0 #3b0d2e}
.gf-card.sel{background:#fef9c3}
.gf-card.unk{background:#f5d0e3;color:#7a3a62}
.gf-tabs{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}
.gf-tab{font:inherit;font-weight:900;font-size:13px;padding:6px 12px;border-radius:999px;border:2.5px solid #3b0d2e;background:#fff;cursor:pointer;color:#3b0d2e}
.gf-tab.on{background:#3b0d2e;color:#fde68a}
.gf-up{display:flex;gap:10px;align-items:center;background:#fff;border:2.5px solid #3b0d2e;border-radius:16px;padding:8px 10px;box-shadow:0 3px 0 #3b0d2e}
.gf-pips{display:flex;gap:3px;margin-top:3px}
.gf-pip{width:14px;height:7px;border-radius:4px;border:1.5px solid #3b0d2e;background:#fff}
.gf-pip.on{background:#a3e635}
.gf-stat{display:flex;justify-content:space-between;font-weight:800;padding:5px 2px;border-bottom:2px dashed rgba(59,13,46,.15);font-size:14px}
.gf-grade{width:84px;height:84px;border-radius:50%;border:4px solid #3b0d2e;display:grid;place-items:center;font-size:50px;font-weight:900;box-shadow:0 5px 0 #3b0d2e;flex:none;animation:gf-stamp .6s cubic-bezier(.3,1.8,.5,1) .2s both}
.gf-coinpill{display:inline-flex;align-items:center;gap:6px;background:#3b0d2e;color:#fde68a;border-radius:999px;padding:4px 12px 4px 6px;font-weight:900}
.gf-coin{width:18px;height:18px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fef08a,#ca8a04);border:2px solid #3b0d2e;display:inline-block}
.gf-switch{display:flex;align-items:center;gap:8px;font-weight:800;font-size:14px;cursor:pointer;color:#fce7f3;background:rgba(40,6,32,.55);padding:6px 12px;border-radius:999px;border:2px solid rgba(255,200,225,.35)}
.gf-switch i{width:34px;height:20px;border-radius:999px;background:#6b2150;position:relative;transition:background .2s}
.gf-switch i:after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .2s}
.gf-switch.on i{background:#14b8a6}
.gf-switch.on i:after{left:16px}
@keyframes gf-bob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-8%) rotate(2deg)}}
@keyframes gf-pop{from{transform:scale(.7);opacity:0}to{transform:scale(1);opacity:1}}
.gf-tip{animation-name:gf-tippop}
@keyframes gf-tippop{from{transform:translateX(-50%) scale(.7);opacity:0}to{transform:translateX(-50%) scale(1);opacity:1}}
@keyframes gf-drop{from{transform:translateY(-30px);opacity:0}to{transform:none;opacity:1}}
@keyframes gf-fade{from{opacity:0}to{opacity:1}}
@keyframes gf-stamp{from{transform:scale(2.4) rotate(-20deg);opacity:0}to{transform:scale(1) rotate(-6deg);opacity:1}}
`;

function Switch({ on, label, onClick }) {
  return <button type="button" className={"gf-switch" + (on ? " on" : "")} onClick={onClick} style={{ font: "inherit" }}><i />{label}</button>;
}

// ------------------------------------------------------------------ main
export default function GutFeeling() {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const grabRef = useRef(null);
  const R = useRef(null);
  if (!R.current) R.current = { save: loadSave(), g: null, L: null, mode: "title", t: 0, evolve: null, audio: null, ending: null, dpr: 1 };
  const [mode, setModeState] = useState("title");
  const [layout, setLayout] = useState(null);
  const [tip, setTip] = useState(-1);
  const [toasts, setToasts] = useState([]);
  const [report, setReport] = useState(null);
  const [evolveInfo, setEvolveInfo] = useState(null);
  const [evolveReady, setEvolveReady] = useState(false);
  const [ending, setEnding] = useState(null);
  const [sound, setSoundState] = useState(() => loadFlag(SOUND_KEY));
  const [music, setMusicState] = useState(() => loadFlag(MUSIC_KEY));
  const [touchUI, setTouchUI] = useState(() => typeof window !== "undefined" && window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);

  const setMode = useCallback((m) => { R.current.mode = m; setModeState(m); }, []);
  const play = useCallback((name, gap) => { const a = R.current.audio; if (a) a.play(name, gap); }, []);
  const persist = useCallback(() => writeSave(R.current.save), []);

  const toast = useCallback((title, sub, kind = "info") => {
    const id = Math.random();
    setToasts((ts) => [...ts.slice(-2), { id, title, sub, kind }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 3200);
  }, []);

  // audio lives for the lifetime of the component
  useEffect(() => {
    const a = createAudio();
    a.setSound(loadFlag(SOUND_KEY)); a.setMusic(loadFlag(MUSIC_KEY));
    R.current.audio = a;
    return () => { a.close(); R.current.audio = null; };
  }, []);
  const unlockAudio = () => { const a = R.current.audio; if (a) a.unlock(); };

  const toggleSound = () => { const v = !sound; setSoundState(v); saveFlag(SOUND_KEY, v); R.current.audio && R.current.audio.setSound(v); unlockAudio(); if (v) play("click"); };
  const toggleMusic = () => { const v = !music; setMusicState(v); saveFlag(MUSIC_KEY, v); R.current.audio && R.current.audio.setMusic(v); unlockAudio(); };

  const fitGame = () => {
    const { g, L } = R.current;
    if (g && L) setWorldWidth(g, (WORLD_H * L.st.w) / Math.max(1, L.st.h));
  };

  const startDay = useCallback(() => {
    unlockAudio();
    const s = R.current;
    s.g = createGame(s.save, (n, gap) => s.audio && s.audio.play(n, gap));
    s.ending = null; setEnding(null);
    fitGame();
    setTip(s.g.tut >= 0 ? s.g.tut : -1);
    setReport(null);
    setMode("play");
    play("menu");
  }, [play, setMode]);

  // ------------------------------------------------ resize + main loop
  useEffect(() => {
    const root = rootRef.current, canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const s = R.current;
    const resize = () => {
      const r = root.getBoundingClientRect();
      const cw = Math.max(200, Math.round(r.width)), ch = Math.max(200, Math.round(r.height));
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      s.dpr = dpr;
      canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
      s.L = computeLayout(cw, ch);
      fitGame();
      setLayout(s.L);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(root);
    resize();

    let raf = 0, last = performance.now();
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      let dt = (now - last) / 1000; last = now;
      if (dt > 0.05) dt = 0.05;
      if (document.hidden) return;
      s.t += dt;
      const L = s.L;
      if (!L) return;
      ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
      const m = s.mode, g = s.g;
      if (m === "evolve" && s.evolve) {
        s.evolve.t += dt;
        drawEvolveScene(ctx, L.cw, L.ch, s.evolve.t, s.evolve.from, s.evolve.to);
        if (s.evolve.t > 3.0 && !s.evolve.ready) { s.evolve.ready = true; setEvolveReady(true); }
      } else if ((m === "play" || m === "paused" || m === "report") && g) {
        if (m === "play") {
          step(g, dt);
          if (s.ending) {
            s.ending.t += dt;
            if (s.ending.t > 1.8 && !s.ending.done) {
              s.ending.done = true;
              const rep = finishDay(g);
              handleEvents(g);
              writeSave(s.save);
              setReport(rep);
              setMode("report");
            }
          }
        }
        ctx.fillStyle = "#1a0414"; ctx.fillRect(0, 0, L.cw, L.ch);
        drawStomach(ctx, g, L, s.t);
        drawOutside(ctx, g, L, s.t);
        drawHud(ctx, g, L, s.t, 96);
        handleEvents(g);
        const gb = grabRef.current;
        if (gb) { const want = g.player.carry ? "DROP" : "GRAB"; if (gb.textContent !== want) gb.textContent = want; }
      } else {
        drawTitleScene(ctx, L.cw, L.ch, s.t, s.save.stage);
      }
    };
    raf = requestAnimationFrame(frame);

    const onVis = () => {
      const a = s.audio;
      if (document.hidden) {
        if (a) a.pause(true);
        if (s.mode === "play") setMode("paused");
        if (s.g) s.g.keys.clear();
      } else if (a) a.pause(false);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener("visibilitychange", onVis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleEvents(g) {
    if (!g.events.length) return;
    const evs = g.events; g.events = [];
    for (const e of evs) {
      if (e.type === "tip") setTip(e.data);
      else if (e.type === "ach") toast("Achievement: " + e.data.name, e.data.desc, "ach");
      else if (e.type === "toast") toast(e.data, "", "info");
      else if (e.type === "save") writeSave(R.current.save);
      else if (e.type === "seen") {
        const [k, id] = e.data.split(":");
        if (k === "s") toast("New in the journal", SNACKS[id].name, "seen");
        else if (k === "m") toast("New parasite: " + MONSTERS[id].name, MONSTERS[id].blurb, "seen");
      } else if (e.type === "dayEnd") {
        R.current.ending = { t: 0, reason: e.data, done: false };
        setEnding(e.data);
        if (e.data === "time") play("fanfare");
      }
    }
  }

  // ------------------------------------------------------------ keys
  useEffect(() => {
    const typing = (e) => { const t = e.target; return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable); };
    const down = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
      const s = R.current, g = s.g;
      if (s.mode === "play" && g) {
        unlockAudio();
        const k = KEYMAP[e.key];
        if (k) { e.preventDefault(); g.keys.add(k); return; }
        if (e.key === " " || e.key === "Enter" || e.key === "e" || e.key === "E") { e.preventDefault(); if (!e.repeat) grab(g); return; }
        if (e.key === "1" || e.key === "2" || e.key === "3") { e.preventDefault(); pickOption(g, Number(e.key) - 1); return; }
        if (e.key === "Escape" || e.key === "p" || e.key === "P") { e.preventDefault(); g.keys.clear(); setMode("paused"); play("click"); return; }
      } else if (s.mode === "paused" && (e.key === "Escape" || e.key === "p" || e.key === "P")) {
        e.preventDefault(); setMode("play"); play("click");
      }
    };
    const up = (e) => { const k = KEYMAP[e.key]; const g = R.current.g; if (k && g) g.keys.delete(k); };
    const blur = () => { const g = R.current.g; if (g) g.keys.clear(); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --------------------------------------------------------- pointer
  const localXY = (e) => { const r = canvasRef.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const inRect = (x, y, r) => x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;
  const onPointerDown = (e) => {
    unlockAudio();
    if (e.pointerType === "touch" && !touchUI) setTouchUI(true);
    const s = R.current, g = s.g, L = s.L;
    if (s.mode !== "play" || !g || !L) return;
    const [x, y] = localXY(e);
    const rects = g.menuRects || [];
    for (let i = 0; i < rects.length; i++) if (inRect(x, y, rects[i])) { pickOption(g, i); return; }
    if (inRect(x, y, L.st)) {
      const R0 = e.pointerType === "touch" ? 52 : 46;
      g.joy = { active: true, id: e.pointerId, ox: x, oy: y, dx: 0, dy: 0, R: R0, show: true };
      try { canvasRef.current.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  };
  const onPointerMove = (e) => {
    const s = R.current, g = s.g;
    if (!g) return;
    const [x, y] = localXY(e);
    if (g.joy.active && g.joy.id === e.pointerId) {
      const j = g.joy;
      let dx = (x - j.ox) / j.R, dy = (y - j.oy) / j.R;
      const l = Math.hypot(dx, dy);
      if (l > 1) {
        // drag the base along so the stick never feels stuck
        j.ox = x - (dx / l) * j.R; j.oy = y - (dy / l) * j.R;
        dx /= l; dy /= l;
      }
      j.dx = Math.hypot(dx, dy) < 0.12 ? 0 : dx; j.dy = Math.hypot(dx, dy) < 0.12 ? 0 : dy;
    } else if (e.pointerType === "mouse") {
      const rects = g.menuRects || [];
      let h = -1;
      for (let i = 0; i < rects.length; i++) if (inRect(x, y, rects[i])) h = i;
      g.menu.hover = h;
      canvasRef.current.style.cursor = h >= 0 ? "pointer" : "default";
    }
  };
  const onPointerUp = (e) => {
    const g = R.current.g;
    if (g && g.joy.active && g.joy.id === e.pointerId) g.joy = { active: false, dx: 0, dy: 0 };
  };

  // ------------------------------------------------------------ flows
  const s = R.current;
  const save = s.save;
  const goShop = () => { play("click"); setMode("shop"); };
  const afterReport = () => {
    play("click");
    if (save.pendingEvolve > 0) {
      const ev = applyEvolution(save);
      writeSave(save);
      s.evolve = { ...ev, t: 0, ready: false };
      setEvolveInfo(ev); setEvolveReady(false);
      setMode("evolve");
      setTimeout(() => play("evolve"), 300);
      setTimeout(() => play("burp"), 2500);
    } else goShop();
  };
  const quitToTitle = () => { play("click"); persist(); s.g = null; setMode("title"); };
  const [confirmReset, setConfirmReset] = useState(false);
  const resetAll = () => {
    if (!confirmReset) { setConfirmReset(true); setTimeout(() => setConfirmReset(false), 3000); return; }
    R.current.save = newSave(); writeSave(R.current.save); setConfirmReset(false); play("lose"); rerender();
  };
  const buy = (id) => {
    if (buyUpgrade(save, id)) { play("buy"); writeSave(save); rerender(); if (s.g) buildGeo(s.g); }
    else play("deny");
  };

  const tipText = (n) => (TIPS[n] || "")
    .replace("{move}", touchUI ? "drag anywhere in the stomach" : "WASD / arrow keys")
    .replace("{grab}", touchUI ? "The GRAB button" : "Space");

  const L = layout;
  const hudBtnTop = L ? Math.round((L.hudH - 36) / 2) : 6;

  return (
    <div ref={rootRef} className="gf-root" style={{ flex: 1, minHeight: 0, position: "relative" }} data-testid="decoy-gutfeeling">
      <style>{CSS}</style>
      <canvas ref={canvasRef} className="gf-main" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onContextMenu={(e) => e.preventDefault()} />

      {/* ---------------- in-game DOM bits */}
      {(mode === "play" || mode === "paused") && L && (
        <>
          <button type="button" className="gf-round" style={{ top: hudBtnTop, right: 52 }} aria-label="Sound" onClick={toggleSound}><SvgIcon name={sound ? "sound" : "mute"} /></button>
          <button type="button" className="gf-round" style={{ top: hudBtnTop, right: 10 }} aria-label="Pause" onClick={() => { play("click"); setMode("paused"); }}><SvgIcon name="pause" /></button>
          {touchUI && mode === "play" && (
            <button ref={grabRef} type="button" className="gf-grab" style={{ right: 14, bottom: 16 }}
              onPointerDown={(e) => { e.preventDefault(); unlockAudio(); if (s.g) grab(s.g); }} />
          )}
          {tip >= 0 && mode === "play" && (
            <div key={tip} className="gf-tip" style={{ top: L.st.y + Math.max(48, L.hudH) }}>{tipText(tip)}</div>
          )}
          {ending && mode === "play" && (
            <div className="gf-banner" style={{ top: L.st.y + L.st.h * 0.35 }}>{ending === "health" ? "Tummy trouble!" : "Sundown!"}</div>
          )}
        </>
      )}

      <div className="gf-toasts" style={{ top: (L ? L.hudH : 40) + 6 }}>
        {toasts.map((t) => (
          <div key={t.id} className="gf-toast">
            {t.kind === "ach" ? <SvgIcon name="trophy" /> : null}
            <div>{t.title}{t.sub ? <small>{t.sub}</small> : null}</div>
          </div>
        ))}
      </div>

      {mode === "title" && <Title save={save} onPlay={startDay} go={(m) => { unlockAudio(); play("click"); setMode(m); }} sound={sound} music={music} toggleSound={toggleSound} toggleMusic={toggleMusic} resetAll={resetAll} confirmReset={confirmReset} />}
      {mode === "paused" && (
        <div className="gf-ov">
          <div className="gf-panel" style={{ maxWidth: 400, textAlign: "center" }}>
            <h2 className="gf-h">Paused</h2>
            <p className="gf-sub">Bellow is holding its breath.</p>
            <div className="gf-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
              <button type="button" className="gf-btn big" onClick={() => { play("click"); setMode("play"); }}>Resume</button>
              <div className="gf-row" style={{ background: "#3b0d2e", borderRadius: 16, padding: 8 }}>
                <Switch on={sound} label="Sound" onClick={toggleSound} />
                <Switch on={music} label="Music" onClick={toggleMusic} />
              </div>
              <HowTo touch={touchUI} />
              <button type="button" className="gf-btn ghost" onClick={quitToTitle}>Quit to title (lose today)</button>
            </div>
          </div>
        </div>
      )}
      {mode === "report" && report && <Report rep={report} save={save} onNext={afterReport} />}
      {mode === "shop" && <Shop save={save} buy={buy} onStart={startDay} onTitle={() => { play("click"); setMode("title"); }} />}
      {mode === "journal" && <Journal save={save} onBack={() => { play("click"); setMode("title"); }} />}
      {mode === "trophies" && <Trophies save={save} onBack={() => { play("click"); setMode("title"); }} />}
      {mode === "evolve" && evolveInfo && evolveReady && (
        <div className="gf-ov" style={{ background: "transparent", alignItems: "flex-end" }}>
          <div className="gf-panel" style={{ maxWidth: 480, textAlign: "center" }}>
            <h2 className="gf-h">{CREATURE_NAME} evolved!</h2>
            <p className="gf-sub" style={{ marginBottom: 6 }}>{STAGES[evolveInfo.from].name} → <b>{STAGES[evolveInfo.to].name}</b> · now living in the {STAGES[evolveInfo.to].place}</p>
            <p style={{ fontWeight: 700, margin: "0 0 10px", fontSize: 14 }}>{STAGES[evolveInfo.to].blurb}</p>
            <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 4 }}>New snacks on the menu</div>
            <div className="gf-row" style={{ marginBottom: 12 }}>
              {Object.entries(SNACKS).filter(([, v]) => v.stage === evolveInfo.to).map(([id, v]) => (
                <div key={id} style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: 11, fontWeight: 800, width: 64 }}><Icon kind="snack" id={id} size={46} />{v.name}</div>
              ))}
            </div>
            <button type="button" className="gf-btn big" onClick={goShop}>Continue</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------ screens
function HowTo({ touch }) {
  return (
    <div style={{ textAlign: "left", fontSize: 13, fontWeight: 700, background: "#fff", border: "2.5px solid #3b0d2e", borderRadius: 14, padding: "8px 12px", lineHeight: 1.45 }}>
      <div><b>Move:</b> {touch ? "drag anywhere in the stomach" : "WASD / arrows (or drag with the mouse)"}</div>
      <div><b>Grab / drop:</b> {touch ? "GRAB button" : "Space or E"}</div>
      <div><b>Feed Bellow:</b> tap a snack card{touch ? "" : " or press 1 / 2 / 3"}</div>
      <div><b>Food</b> → acid pool. <b>Poison</b> → drop at a SPIT valve. <b>Coins</b> → touch them.</div>
      <div><b>Parasites:</b> ram them fast to stun, then touch to slurp.</div>
    </div>
  );
}

function Title({ save, onPlay, go, sound, music, toggleSound, toggleMusic, resetAll, confirmReset }) {
  const fresh = save.stats.days === 0 && !save.tutorialDone;
  const letters = (w, cls) => w.split("").map((ch, i) => <span key={i} className={cls} style={{ animationDelay: `${i * 0.09}s` }}>{ch}</span>);
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", padding: "4vh 14px 3vh", overflow: "auto" }}>
      <div style={{ textAlign: "center" }}>
        <div className="gf-logo">{letters("Gut", "g1")}&nbsp;{letters("Feeling", "g2")}</div>
        <div style={{ marginTop: 10, fontWeight: 800, color: "#fce7f3", textShadow: "0 2px 0 #3b0d2e", fontSize: 15 }}>
          Life inside the belly of {CREATURE_NAME} the {STAGES[save.stage].name}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }}>
        <button type="button" className="gf-btn big" onClick={onPlay}>{fresh ? "Play" : `Play Day ${save.day}`}</button>
        <div className="gf-row">
          {!fresh && <button type="button" className="gf-btn gold" onClick={() => go("shop")}>Gut Shop <span className="gf-coin" style={{ verticalAlign: -3, marginLeft: 4 }} /> {save.coins}</button>}
          <button type="button" className="gf-btn pink" onClick={() => go("journal")}>Journal</button>
          <button type="button" className="gf-btn ghost" onClick={() => go("trophies")}>Trophies</button>
        </div>
        <div className="gf-row">
          <Switch on={sound} label="Sound" onClick={toggleSound} />
          <Switch on={music} label="Music" onClick={toggleMusic} />
          {!fresh && <button type="button" className="gf-switch" style={{ font: "inherit" }} onClick={resetAll}>{confirmReset ? "Tap again to erase" : "Reset save"}</button>}
        </div>
      </div>
    </div>
  );
}

function Report({ rep, save, onNext }) {
  const colors = { A: "#86efac", B: "#5eead4", C: "#fde047", D: "#fdba74", F: "#fca5a5" };
  const next = STAGES[save.stage + 1];
  const prevG = STAGES[save.stage].growth;
  const gk = next ? Math.min(1, (save.growth - prevG) / (next.growth - prevG)) : 1;
  return (
    <div className="gf-ov">
      <div className="gf-panel" style={{ maxWidth: 460 }}>
        <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 8 }}>
          <div className="gf-grade" style={{ background: colors[rep.grade] }}>{rep.grade}</div>
          <div>
            <h2 className="gf-h">Day {rep.day} report</h2>
            <p className="gf-sub" style={{ margin: 0 }}>{rep.failed ? "Bellow's tummy gave out early. " : ""}{GRADE_TEXT[rep.grade]}</p>
          </div>
        </div>
        <div className="gf-stat"><span>Snacks eaten</span><span>{rep.snacks}</span></div>
        <div className="gf-stat"><span>Foods digested</span><span>{rep.digested}</span></div>
        <div className="gf-stat"><span>Things spat out</span><span>{rep.spat}</span></div>
        <div className="gf-stat"><span>Parasites slurped</span><span>{rep.monsters}</span></div>
        <div className="gf-stat"><span>Avg fullness / happy / health</span><span>{rep.avgHunger} · {rep.happy} · {rep.health}</span></div>
        <div className="gf-stat"><span>Coins collected</span><span>{rep.coins}</span></div>
        <div className="gf-stat"><span>Happy-tummy bonus</span><span>+{rep.bonus}</span></div>
        <div className="gf-stat" style={{ borderBottom: "none" }}><span>Growth gained</span><span>+{rep.growth}</span></div>
        <div style={{ margin: "8px 0 4px", fontWeight: 900, fontSize: 13 }}>{next ? (rep.evolve ? "Bellow is ready to evolve!" : `Growth to ${next.name}`) : "Bellow is fully grown!"}</div>
        <div style={{ height: 14, borderRadius: 8, border: "2.5px solid #3b0d2e", background: "#fff", overflow: "hidden", marginBottom: 14 }}>
          <div style={{ width: `${(rep.evolve ? 1 : gk) * 100}%`, height: "100%", background: "linear-gradient(#d9f99d,#65a30d)", transition: "width 1s" }} />
        </div>
        <div className="gf-row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span className="gf-coinpill"><span className="gf-coin" /> {save.coins}</span>
          <button type="button" className={"gf-btn big" + (rep.evolve ? " gold" : "")} onClick={onNext}>{rep.evolve ? "Watch Bellow evolve!" : "To the Gut Shop"}</button>
        </div>
      </div>
    </div>
  );
}

function Shop({ save, buy, onStart, onTitle }) {
  return (
    <div className="gf-ov">
      <div className="gf-panel" style={{ maxWidth: 620 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div>
            <h2 className="gf-h">Gut Shop</h2>
            <p className="gf-sub" style={{ margin: 0 }}>Grow new organs for Bellow's belly.</p>
          </div>
          <span className="gf-coinpill" style={{ fontSize: 18 }}><span className="gf-coin" /> {save.coins}</span>
        </div>
        <div className="gf-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(250px,1fr))", margin: "12px 0" }}>
          {UPGRADES.map((u) => {
            const lvl = save.upgrades[u.id] || 0, max = u.costs.length, cost = u.costs[lvl];
            return (
              <div key={u.id} className="gf-up">
                <Icon kind="upgrade" id={u.id} size={52} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 900, fontSize: 15 }}>{u.name}</div>
                  <div style={{ fontWeight: 700, fontSize: 12, opacity: 0.75, lineHeight: 1.25 }}>{u.desc}</div>
                  <div className="gf-pips">{u.costs.map((_, i) => <span key={i} className={"gf-pip" + (i < lvl ? " on" : "")} />)}</div>
                </div>
                {lvl < max
                  ? <button type="button" className="gf-btn sm gold" disabled={save.coins < cost} onClick={() => buy(u.id)}><span className="gf-coin" style={{ width: 13, height: 13, verticalAlign: -2 }} /> {cost}</button>
                  : <span style={{ fontWeight: 900, fontSize: 12, color: "#4d7c0f" }}>MAX</span>}
              </div>
            );
          })}
        </div>
        <div className="gf-row" style={{ justifyContent: "space-between" }}>
          <button type="button" className="gf-btn ghost" onClick={onTitle}>Title</button>
          <button type="button" className="gf-btn big" onClick={onStart}>Start Day {save.day}</button>
        </div>
      </div>
    </div>
  );
}

function Journal({ save, onBack }) {
  const [tab, setTab] = useState("s");
  const [sel, setSel] = useState(null);
  const lists = { s: Object.keys(SNACKS), t: Object.keys(THINGS), m: Object.keys(MONSTERS) };
  const total = allJournalIds().length, found = allJournalIds().filter((k) => save.seen[k]).length;
  const kind = tab === "s" ? "snack" : tab === "t" ? "thing" : "monster";
  const info = (id) => (tab === "s" ? SNACKS[id] : tab === "t" ? THINGS[id] : MONSTERS[id]);
  const selSeen = sel && save.seen[tab + ":" + sel];
  return (
    <div className="gf-ov">
      <div className="gf-panel" style={{ maxWidth: 640 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div><h2 className="gf-h">Creature Journal</h2><p className="gf-sub" style={{ margin: 0 }}>{found} / {total} discovered</p></div>
          <button type="button" className="gf-btn ghost sm" onClick={onBack}>Back</button>
        </div>
        <div className="gf-tabs" style={{ marginTop: 10 }}>
          {[["s", "Snacks"], ["t", "Insides"], ["m", "Parasites"]].map(([k, n]) => <button key={k} type="button" className={"gf-tab" + (tab === k ? " on" : "")} onClick={() => { setTab(k); setSel(null); }}>{n}</button>)}
        </div>
        {sel && (
          <div style={{ display: "flex", gap: 12, alignItems: "center", background: "#fff", border: "2.5px solid #3b0d2e", borderRadius: 16, padding: 10, marginBottom: 10 }}>
            <Icon kind={kind} id={sel} size={72} dim={!selSeen} />
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              <div style={{ fontWeight: 900, fontSize: 17 }}>{selSeen ? info(sel).name : "???"}</div>
              {selSeen
                ? (tab === "s"
                  ? <>Contains: {SNACKS[sel].gives.map(([tid, n]) => `${n}× ${THINGS[tid].name}`).join(", ")}{SNACKS[sel].mon ? " and maybe a parasite" : ""}. Appears from the {STAGES[SNACKS[sel].stage].name} stage.</>
                  : info(sel).blurb)
                : tab === "s" ? `Not eaten yet. Appears from the ${STAGES[SNACKS[sel].stage].name} stage.` : "Not discovered yet."}
            </div>
          </div>
        )}
        <div className="gf-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(82px,1fr))" }}>
          {lists[tab].map((id) => {
            const seen = save.seen[tab + ":" + id];
            return (
              <button type="button" key={id} className={"gf-card" + (seen ? "" : " unk") + (sel === id ? " sel" : "")} style={{ fontFamily: "inherit", color: "inherit" }} onClick={() => setSel(id)}>
                <Icon kind={kind} id={id} size={50} dim={!seen} />
                {seen ? info(id).name : "???"}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Trophies({ save, onBack }) {
  const got = ACHIEVEMENTS.filter((a) => save.ach[a.id]).length;
  const st = save.stats;
  return (
    <div className="gf-ov">
      <div className="gf-panel" style={{ maxWidth: 560 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div><h2 className="gf-h">Trophies</h2><p className="gf-sub" style={{ margin: 0 }}>{got} / {ACHIEVEMENTS.length} unlocked</p></div>
          <button type="button" className="gf-btn ghost sm" onClick={onBack}>Back</button>
        </div>
        <div className="gf-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", margin: "12px 0" }}>
          {ACHIEVEMENTS.map((a) => {
            const on = !!save.ach[a.id];
            return (
              <div key={a.id} style={{ display: "flex", gap: 10, alignItems: "center", background: on ? "#fef9c3" : "#f5d0e3", border: "2.5px solid #3b0d2e", borderRadius: 14, padding: "7px 10px", opacity: on ? 1 : 0.7 }}>
                <div style={{ width: 34, height: 34, borderRadius: "50%", border: "2.5px solid #3b0d2e", display: "grid", placeItems: "center", background: on ? "#f59e0b" : "#fff", color: "#3b0d2e", flex: "none" }}><SvgIcon name="trophy" /></div>
                <div style={{ fontWeight: 700, fontSize: 12, lineHeight: 1.25 }}><div style={{ fontWeight: 900, fontSize: 14 }}>{a.name}</div>{a.desc}</div>
              </div>
            );
          })}
        </div>
        <div style={{ fontWeight: 900, marginBottom: 4 }}>Lifetime stats</div>
        <div className="gf-stat"><span>Days survived</span><span>{st.days}</span></div>
        <div className="gf-stat"><span>Snacks eaten · digested · spat</span><span>{st.eaten} · {st.digested} · {st.spat}</span></div>
        <div className="gf-stat"><span>Parasites slurped · burps</span><span>{st.monsters} · {st.burps}</span></div>
        <div className="gf-stat" style={{ borderBottom: "none" }}><span>Coins earned · best grade</span><span>{st.coinsTotal} · {st.bestGrade || "-"}</span></div>
      </div>
    </div>
  );
}
