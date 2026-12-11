import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ROOMS } from "./levels.js";
import { loadRoom, step, DT, COMBOS, FLAVOURS, FLAVOUR_KEYS, powers, stars as starsFor } from "./engine.js";
import { createRenderer, resize, enterRoom, handleEvents, render, renderMenu, fmtTime, fillKeys } from "./render.js";
import { createAudio } from "./audio.js";
import { drawFlavour, drawGoo, drawBlobIcon } from "./art.js";
import { CSS } from "./styles.js";

// Schlorp: The Taste Lab. A side-view puzzle platformer: you are a jelly
// blob in a giant kitchen and you become what you slurp. Hold up to three
// flavours, spit out the last one, and mix pairs into combo recipes.

const SAVE_KEY = "schlorp_tastelab_save";
const SFX_KEY = "schlorp_tastelab_sound";
const MUSIC_KEY = "schlorp_tastelab_music";

function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (s && typeof s === "object") return { rooms: s.rooms || {}, recipes: s.recipes || [], flavours: s.flavours || [] };
  } catch {
    /* ignore */
  }
  return { rooms: {}, recipes: [], flavours: [] };
}
function storeSave(s) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
function loadFlag(key) {
  try {
    return localStorage.getItem(key) !== "0";
  } catch {
    return true;
  }
}
function storeFlag(key, v) {
  try {
    localStorage.setItem(key, v ? "1" : "0");
  } catch {
    /* ignore */
  }
}

const roomStars = (r) => (r ? (r.done ? 1 : 0) + (r.allGoo ? 1 : 0) + (r.fast ? 1 : 0) : 0);
const unlocked = (save, i) => i === 0 || !!save.rooms[i - 1]?.done;

const KEY_NAMES = { move: "←/→", jump: "↑ or Space", up: "↑", down: "↓", spit: "X", act: "Z" };
const TOUCH_NAMES = { move: "Use the pad", jump: "JUMP", up: "pad-up", down: "pad-down", spit: "SPIT", act: "the combo button" };

const GAME_CODES = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "KeyA", "KeyD", "KeyW", "KeyS", "KeyX", "KeyK", "KeyZ", "KeyJ", "KeyR", "Escape", "KeyP", "Enter"]);

export default function TasteLab() {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const R = useRef(null);
  const game = useRef(null);
  const audio = useRef(null);
  const input = useRef({ held: { left: false, right: false, up: false, down: false, jump: false }, pressed: {}, pad: { left: false, right: false, up: false, down: false } });
  const [screen, setScreen] = useState("title");
  const [overlay, setOverlay] = useState(null); // pause | complete | combo
  const [save, setSave] = useState(loadSave);
  const [sfx, setSfx] = useState(() => loadFlag(SFX_KEY));
  const [music, setMusic] = useState(() => loadFlag(MUSIC_KEY));
  const [room, setRoom] = useState(0);
  const [result, setResult] = useState(null);
  const [comboCard, setComboCard] = useState(null);
  const [touch, setTouch] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [hudInfo, setHudInfo] = useState({ act: null });
  const st = useRef({ comboQueue: [] });
  useLayoutEffect(() => {
    Object.assign(st.current, { screen, overlay, room, save, touch });
  });
  const names = touch ? TOUCH_NAMES : KEY_NAMES;

  // ---------------------------------------------------------------- setup
  useEffect(() => {
    audio.current = createAudio();
    return () => audio.current.close();
  }, []);
  useEffect(() => {
    audio.current?.setSfx(sfx);
    storeFlag(SFX_KEY, sfx);
  }, [sfx]);
  useEffect(() => {
    audio.current?.setMusic(music);
    storeFlag(MUSIC_KEY, music);
  }, [music]);
  useEffect(() => storeSave(save), [save]);

  useLayoutEffect(() => {
    const cv = canvasRef.current;
    R.current = createRenderer(cv);
    const el = rootRef.current;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      resize(R.current, r.width, r.height, dpr);
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (R.current) {
      R.current.touch = touch;
      R.current.keyNames = names;
    }
  }, [touch, names]);

  const unlockAudio = useCallback(() => {
    audio.current?.unlock();
    audio.current?.startMusic();
  }, []);

  // ---------------------------------------------------------------- game flow
  const startRoom = useCallback((i) => {
    const g = loadRoom(i, st.current.save.recipes);
    game.current = g;
    input.current.pressed = {};
    if (R.current) enterRoom(R.current, g);
    setRoom(i);
    setResult(null);
    setOverlay(null);
    setScreen("play");
  }, []);

  const restartRoom = useCallback(() => {
    const g = game.current;
    if (!g) return;
    const ng = loadRoom(g.index, st.current.save.recipes);
    game.current = ng;
    if (R.current) {
      R.current.parts.length = 0;
      R.current.anims.length = 0;
      R.current.toast = null;
      R.current.roomIntro = 0;
    }
    setOverlay(null);
  }, []);

  const onWin = useCallback((g) => {
    const i = g.index;
    const s = starsFor(i, g.result);
    setSave((old) => {
      const prev = old.rooms[i] || {};
      const rec = {
        done: true,
        allGoo: prev.allGoo || s.allGoo,
        fast: prev.fast || s.fast,
        best: prev.best ? Math.min(prev.best, g.result.time) : g.result.time,
        goo: Math.max(prev.goo || 0, g.result.goo),
      };
      return { ...old, rooms: { ...old.rooms, [i]: rec } };
    });
    const prevBest = st.current.save.rooms[i]?.best;
    setResult({ ...g.result, ...s, index: i, newBest: !prevBest || g.result.time < prevBest });
    setOverlay("complete");
  }, []);

  // ---------------------------------------------------------------- main loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let menuT = 0;
    let lastAct = null;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      let dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const Rn = R.current;
      if (!Rn) return;
      const s = st.current;
      const hidden = document.hidden;
      if (s.screen === "play" && game.current) {
        let g = game.current;
        const running = !s.overlay && !hidden;
        if (running) {
          acc += dt;
          let n = 0;
          while (acc >= DT && n < 12) {
            const inp = buildInput(input.current);
            step(g, inp);
            acc -= DT;
            n++;
            if (g.events.length) {
              handleEvents(Rn, g, audio.current);
              for (const e of g.events) {
                if (e.type === "combo") s.comboQueue.push(e.id);
                if (e.type === "slurp") rememberFlavour(e.flavour);
              }
              g.events.length = 0;
            }
            if (g.needReset) {
              const ng = loadRoom(g.index, s.save.recipes);
              game.current = g = ng;
              Rn.roomIntro = 0;
              Rn.blob.trail.length = 0;
            }
          }
          if (acc > DT * 4) acc = 0;
          if (s.comboQueue.length && !g.won) {
            const id = s.comboQueue.shift();
            setComboCard(id);
            setSave((old) => (old.recipes.includes(id) ? old : { ...old, recipes: [...old.recipes, id] }));
            setOverlay("combo");
            audio.current.play("combo");
          }
          if (g.won && g.winT > 1.05 && !g.reported) {
            g.reported = true;
            onWin(g);
          }
        } else acc = 0;
        render(Rn, g, running ? dt : 0, { paused: !running });
        // which combo button label to show on touch
        const pw = powers(g.p);
        const act = pw.rocket ? "Dash" : pw.steam ? "Steam" : pw.pound ? "Pound" : null;
        if (act !== lastAct) {
          lastAct = act;
          setHudInfo({ act });
        }
      } else {
        menuT += dt;
        renderMenu(Rn, menuT, hidden ? 0 : dt, s.screen === "title" ? "" : "dim");
      }
    };
    const rememberFlavour = (f) => {
      setSave((old) => (old.flavours.includes(f) ? old : { ...old, flavours: [...old.flavours, f] }));
    };
    raf = requestAnimationFrame(frame);
    const onVis = () => {
      if (document.hidden) {
        audio.current?.suspend();
        if (st.current.screen === "play" && !st.current.overlay && !game.current?.won) setOverlay("pause");
      } else audio.current?.resume();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [onWin]);

  // ---------------------------------------------------------------- keyboard
  useEffect(() => {
    const typing = (e) => {
      const t = e.target;
      return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    };
    const down = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
      if (!GAME_CODES.has(e.code)) return;
      const s = st.current;
      unlockAudio();
      const inp = input.current;
      if (s.screen !== "play") {
        if (e.code === "Escape" && s.screen !== "title") {
          e.preventDefault();
          setScreen(s.screen === "book" && game.current && s.overlay === "pause" ? "play" : "title");
        }
        return;
      }
      e.preventDefault();
      if (e.repeat && !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "KeyA", "KeyD", "KeyW", "KeyS"].includes(e.code)) return;
      if (s.overlay === "combo") {
        if (e.code === "Enter" || e.code === "Space" || e.code === "Escape" || e.code === "KeyZ") setOverlay(null);
        return;
      }
      if (s.overlay === "complete") {
        if (e.code === "Enter" || e.code === "Space") {
          const next = s.room + 1;
          if (next < ROOMS.length) startRoom(next);
          else setScreen("map");
        } else if (e.code === "KeyR") startRoom(s.room);
        else if (e.code === "Escape") setScreen("map");
        return;
      }
      if (e.code === "Escape" || e.code === "KeyP") {
        setOverlay(s.overlay === "pause" ? null : "pause");
        return;
      }
      if (s.overlay) return;
      const h = inp.held;
      const P = inp.pressed;
      switch (e.code) {
        case "ArrowLeft": case "KeyA": h.left = true; break;
        case "ArrowRight": case "KeyD": h.right = true; break;
        case "ArrowUp": case "KeyW":
          if (!h.up && !e.repeat) { P.jump = true; P.jumpUp = true; }
          h.up = true; h.jumpUpKey = true; break;
        case "Space":
          if (!h.space) { P.jump = true; P.jumpOther = true; }
          h.space = true; break;
        case "ArrowDown": case "KeyS":
          if (!h.down) P.down = true;
          h.down = true; break;
        case "KeyX": case "KeyK": P.spit = true; break;
        case "KeyZ": case "KeyJ": P.act = true; break;
        case "KeyR": restartRoom(); break;
        default: break;
      }
    };
    const up = (e) => {
      const h = input.current.held;
      switch (e.code) {
        case "ArrowLeft": case "KeyA": h.left = false; break;
        case "ArrowRight": case "KeyD": h.right = false; break;
        case "ArrowUp": case "KeyW": h.up = false; h.jumpUpKey = false; break;
        case "Space": h.space = false; break;
        case "ArrowDown": case "KeyS": h.down = false; break;
        default: break;
      }
    };
    const blur = () => {
      const h = input.current.held;
      h.left = h.right = h.up = h.down = h.space = h.jumpUpKey = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [restartRoom, startRoom, unlockAudio]);

  // detect touch on first touch
  useEffect(() => {
    const el = rootRef.current;
    const onPd = (e) => {
      if (e.pointerType === "touch") setTouch(true);
      unlockAudio();
    };
    el.addEventListener("pointerdown", onPd);
    return () => el.removeEventListener("pointerdown", onPd);
  }, [unlockAudio]);

  const click = () => audio.current?.play("click");
  const go = (scr) => {
    click();
    setScreen(scr);
    if (scr !== "play") setOverlay(null);
  };

  const totalStars = ROOMS.reduce((a, _, i) => a + roomStars(save.rooms[i]), 0);

  return (
    <div ref={rootRef} className="tl-root" style={{ flex: 1, minHeight: 0, position: "relative" }}>
      <style>{CSS}</style>
      <canvas ref={canvasRef} className="tl-canvas" />
      {screen === "title" && (
        <Title
          onPlay={() => { unlockAudio(); go("map"); }}
          onBook={() => { unlockAudio(); go("book"); }}
          sfx={sfx} music={music}
          setSfx={(v) => { unlockAudio(); setSfx(v); }}
          setMusic={(v) => { unlockAudio(); setMusic(v); }}
          totalStars={totalStars}
        />
      )}
      {screen === "map" && (
        <LevelMap save={save} size={size} totalStars={totalStars}
          onPick={(i) => { unlockAudio(); click(); startRoom(i); }}
          onBack={() => go("title")} onBook={() => go("book")} />
      )}
      {screen === "book" && <RecipeBook save={save} names={names} onBack={() => go(game.current && overlay === "pause" ? "play" : "title")} />}
      {screen === "play" && (
        <>
          <button className="tl-pause-btn" aria-label="Pause" onClick={() => { click(); setOverlay(overlay === "pause" ? null : "pause"); }}>
            <span /><span />
          </button>
          {touch && !overlay && <TouchControls input={input} act={hudInfo.act} />}
          {touch && !overlay && (
            <button className="tl-restart-btn" aria-label="Restart room" onClick={() => { click(); restartRoom(); }}>↻</button>
          )}
          {overlay === "pause" && (
            <Modal title="Paused" sub={`Room ${room + 1} · ${ROOMS[room].name}`}>
              <button className="tl-btn tl-primary" onClick={() => { click(); setOverlay(null); }}>Resume</button>
              <button className="tl-btn" onClick={() => { click(); restartRoom(); }}>Restart room <kbd>R</kbd></button>
              <button className="tl-btn" onClick={() => go("map")}>Level select</button>
              <button className="tl-btn" onClick={() => { click(); setScreen("book"); }}>Recipe book</button>
              <div className="tl-toggles">
                <Toggle label="Sound" on={sfx} set={setSfx} />
                <Toggle label="Music" on={music} set={setMusic} />
              </div>
              {!touch && <p className="tl-keys">←/→ move · ↑/Space jump · ↓ drop/slam · X spit · Z recipe · R restart</p>}
            </Modal>
          )}
          {overlay === "combo" && comboCard && <ComboCard id={comboCard} names={names} onClose={() => { click(); setOverlay(null); }} />}
          {overlay === "complete" && result && (
            <Complete result={result} best={save.rooms[result.index]?.best} audio={audio}
              last={result.index === ROOMS.length - 1}
              onNext={() => { click(); if (result.index + 1 < ROOMS.length) startRoom(result.index + 1); else setScreen("map"); }}
              onReplay={() => { click(); startRoom(result.index); }}
              onMap={() => go("map")} />
          )}
        </>
      )}
    </div>
  );
}

function buildInput(inp) {
  const h = inp.held, P = inp.pressed, pad = inp.pad;
  const out = {
    left: h.left || pad.left,
    right: h.right || pad.right,
    up: h.up || pad.up,
    down: h.down || pad.down,
    jump: h.space || h.jumpUpKey || h.touchJump,
    jumpP: !!P.jump,
    jumpUpOnly: !!P.jumpUp && !P.jumpOther,
    downP: !!P.down,
    spitP: !!P.spit,
    actP: !!P.act,
  };
  inp.pressed = {};
  return out;
}

// ------------------------------------------------------------------ UI bits
function Icon({ type, size = 40, silhouette = false, goo = false, blob = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = size * dpr;
    cv.height = size * dpr;
    const c = cv.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, size, size);
    if (blob) drawBlobIcon(c, size / 2, size / 2 + 2, size * 0.36, 0.5);
    else if (goo) drawGoo(c, size / 2, size / 2, size * 0.7, 0, true);
    else drawFlavour(c, type, size / 2, size / 2, size * 0.62, 0.3, { silhouette, glow: !silhouette });
  }, [type, size, silhouette, goo, blob]);
  return <canvas ref={ref} style={{ width: size, height: size }} className="tl-icon" />;
}

function Stars({ n, size = 16, of = 3 }) {
  return (
    <span className="tl-stars" aria-label={`${n} of ${of} stars`}>
      {Array.from({ length: of }, (_, i) => (
        <svg key={i} width={size} height={size} viewBox="-12 -12 24 24" className={i < n ? "on" : ""}>
          <path d="M0,-11 L3.2,-3.6 L11,-3.4 L4.9,1.6 L6.8,9.4 L0,5 L-6.8,9.4 L-4.9,1.6 L-11,-3.4 L-3.2,-3.6Z" />
        </svg>
      ))}
    </span>
  );
}

function Toggle({ label, on, set }) {
  return (
    <button className={`tl-toggle ${on ? "on" : ""}`} onClick={() => set(!on)} aria-pressed={on}>
      <span className="knob" />
      {label}: {on ? "On" : "Off"}
    </button>
  );
}

function Modal({ title, sub, children, wide }) {
  return (
    <div className="tl-modal-wrap">
      <div className={`tl-modal ${wide ? "wide" : ""}`}>
        <h2>{title}</h2>
        {sub && <p className="tl-sub">{sub}</p>}
        <div className="tl-modal-body">{children}</div>
      </div>
    </div>
  );
}

function Title({ onPlay, onBook, sfx, music, setSfx, setMusic, totalStars }) {
  return (
    <div className="tl-screen tl-title">
      <div className="tl-logo">
        <div className="tl-logo-main">
          {"SCHLORP".split("").map((ch, i) => (
            <span key={i} style={{ animationDelay: `${i * 0.08}s` }}>{ch}</span>
          ))}
        </div>
        <div className="tl-logo-sub">The Taste Lab</div>
        <p className="tl-tag">You become what you slurp.</p>
      </div>
      <div className="tl-menu">
        <button className="tl-btn tl-primary tl-big" onClick={onPlay}>Play</button>
        <button className="tl-btn" onClick={onBook}>Recipe Book</button>
        <div className="tl-toggles">
          <Toggle label="Sound" on={sfx} set={setSfx} />
          <Toggle label="Music" on={music} set={setMusic} />
        </div>
        {totalStars > 0 && <div className="tl-total"><Stars n={1} of={1} size={16} /> {totalStars} / {ROOMS.length * 3}</div>}
      </div>
    </div>
  );
}

function LevelMap({ save, size, totalStars, onPick, onBack, onBook }) {
  const cols = size.w < 560 ? 3 : size.w < 900 ? 5 : 7;
  const cellW = Math.min(150, (Math.min(size.w, 1200) - 40) / cols);
  const cellH = size.w < 560 ? 118 : 132;
  const width = cellW * cols;
  const pos = ROOMS.map((_, i) => {
    const row = Math.floor(i / cols);
    let col = i % cols;
    if (row % 2) col = cols - 1 - col;
    return { x: col * cellW + cellW / 2, y: row * cellH + cellH / 2 + Math.sin(i * 1.7) * 8 };
  });
  const rows = Math.ceil(ROOMS.length / cols);
  let d = "";
  pos.forEach((p, i) => {
    if (!i) d += `M${p.x},${p.y}`;
    else {
      const q = pos[i - 1];
      if (Math.abs(q.y - p.y) > cellH / 2) {
        const side = q.x > width / 2 ? 1 : -1;
        d += ` C${q.x + side * cellW * 0.8},${q.y} ${p.x + side * cellW * 0.8},${p.y} ${p.x},${p.y}`;
      } else d += ` Q${(q.x + p.x) / 2},${(q.y + p.y) / 2 - 24} ${p.x},${p.y}`;
    }
  });
  const nextIdx = ROOMS.findIndex((_, i) => !save.rooms[i]?.done);
  return (
    <div className="tl-screen tl-map">
      <header className="tl-head">
        <button className="tl-btn tl-small" onClick={onBack}>← Title</button>
        <div className="tl-head-title">
          <h2>Kitchen 1</h2>
          <div className="tl-total"><Stars n={1} of={1} size={16} /> {totalStars} / {ROOMS.length * 3}</div>
        </div>
        <button className="tl-btn tl-small" onClick={onBook}>Recipes</button>
      </header>
      <div className="tl-map-scroll">
        <div className="tl-map-board" style={{ width, height: rows * cellH + 10 }}>
          <svg className="tl-map-path" width={width} height={rows * cellH + 10}>
            <path d={d} />
          </svg>
          {ROOMS.map((r, i) => {
            const open = unlocked(save, i);
            const rec = save.rooms[i];
            return (
              <button key={i} className={`tl-node ${open ? "" : "locked"} ${i === nextIdx ? "next" : ""} ${rec?.done ? "done" : ""}`}
                style={{ left: pos[i].x, top: pos[i].y }} disabled={!open} onClick={() => onPick(i)}
                title={open ? r.name : "Locked: finish the room before"}>
                <span className="tl-node-disc">{open ? i + 1 : <LockIcon />}</span>
                <span className="tl-node-name">{open ? r.name : "???"}</span>
                <Stars n={roomStars(rec)} size={13} />
              </button>
            );
          })}
        </div>
        <p className="tl-map-help">Stars: finish the room · collect all 3 goo drops · beat the par time</p>
      </div>
    </div>
  );
}

function LockIcon() {
  return (
    <svg width="20" height="22" viewBox="0 0 20 22" aria-hidden>
      <rect x="2" y="9" width="16" height="12" rx="3" fill="currentColor" />
      <path d="M5,9 V6 a5,5 0 0 1 10,0 V9" stroke="currentColor" strokeWidth="2.6" fill="none" />
    </svg>
  );
}

function RecipeBook({ save, names, onBack }) {
  return (
    <div className="tl-screen tl-book-wrap">
      <header className="tl-head">
        <button className="tl-btn tl-small" onClick={onBack}>← Back</button>
        <div className="tl-head-title"><h2>Recipe Book</h2>
          <div className="tl-total">{save.recipes.length} / {COMBOS.length} recipes found</div></div>
        <span style={{ width: 80 }} />
      </header>
      <div className="tl-book">
        <section>
          <h3>Flavours</h3>
          <div className="tl-grid">
            {FLAVOUR_KEYS.map((f) => {
              const known = save.flavours.includes(f);
              return (
                <div key={f} className={`tl-card ${known ? "" : "unknown"}`}>
                  <Icon type={f} size={54} silhouette={!known} />
                  <div>
                    <b>{known ? FLAVOURS[f].name : "???"}</b>
                    <p>{known ? FLAVOURS[f].power : "Not tasted yet."}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        <section>
          <h3>Combo recipes</h3>
          <p className="tl-sub">Hold both flavours in your belly at the same time.</p>
          <div className="tl-grid two">
            {COMBOS.map((c) => {
              const found = save.recipes.includes(c.id);
              return (
                <div key={c.id} className={`tl-card recipe ${found ? "" : "unknown"}`}>
                  <div className="tl-pair">
                    <Icon type={c.a} size={42} silhouette={!found} />
                    <span>+</span>
                    <Icon type={c.b} size={42} silhouette={!found} />
                  </div>
                  <div>
                    <b>{found ? c.name : "Undiscovered recipe"}</b>
                    <p>{found ? fillKeys(c.desc, names) : c.hint}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

function ComboCard({ id, names, onClose }) {
  const c = COMBOS.find((x) => x.id === id);
  return (
    <div className="tl-modal-wrap">
      <div className="tl-modal tl-combo">
        <div className="tl-burst" />
        <p className="tl-kicker">New recipe!</p>
        <div className="tl-pair big">
          <Icon type={c.a} size={64} />
          <span>+</span>
          <Icon type={c.b} size={64} />
        </div>
        <h2>{c.name}</h2>
        <p className="tl-combo-desc">{fillKeys(c.desc, names)}</p>
        <p className="tl-sub">Added to your Recipe Book.</p>
        <button className="tl-btn tl-primary" autoFocus onClick={onClose}>Yum!</button>
      </div>
    </div>
  );
}

function Complete({ result, best, last, onNext, onReplay, onMap, audio }) {
  const got = [true, result.allGoo, result.fast];
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let n = 0;
    const timers = [];
    for (let i = 0; i < 3; i++) {
      timers.push(setTimeout(() => {
        n = i + 1;
        setShown(n);
        if (got[i]) audio.current?.play("star", { k: 1 + i * 0.25 });
      }, 300 + i * 280));
    }
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const labels = ["Cleared", `Goo ${result.goo}/${result.gooTotal}`, `Par ${fmtTime(ROOMS[result.index].par)}`];
  return (
    <div className="tl-modal-wrap">
      <div className="tl-modal tl-complete">
        <p className="tl-kicker">{last ? "Kitchen 1 complete!" : `Room ${result.index + 1} clear`}</p>
        <h2>{ROOMS[result.index].name}</h2>
        <div className="tl-bigstars">
          {got.map((g, i) => (
            <div key={i} className={`tl-bigstar ${i < shown ? (g ? "on" : "off") : "wait"}`}>
              <svg viewBox="-12 -12 24 24" width="58" height="58">
                <path d="M0,-11 L3.2,-3.6 L11,-3.4 L4.9,1.6 L6.8,9.4 L0,5 L-6.8,9.4 L-4.9,1.6 L-11,-3.4 L-3.2,-3.6Z" />
              </svg>
              <span>{labels[i]}</span>
            </div>
          ))}
        </div>
        <div className="tl-stats">
          <div><small>Time</small><b>{fmtTime(result.time)}</b>{result.newBest && <em>New best!</em>}</div>
          <div><small>Best</small><b>{best ? fmtTime(best) : "-"}</b></div>
        </div>
        {last && <p className="tl-sub">You cleared every room of Kitchen 1. Go back for any stars you missed!</p>}
        <div className="tl-row">
          <button className="tl-btn" onClick={onMap}>Map</button>
          <button className="tl-btn" onClick={onReplay}>Replay</button>
          <button className="tl-btn tl-primary" autoFocus onClick={onNext}>{last ? "Finish" : "Next room"}</button>
        </div>
      </div>
    </div>
  );
}

function TouchControls({ input, act }) {
  const padRef = useRef(null);
  const padPtr = useRef(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const setPad = (dx, dy) => {
    const pad = input.current.pad;
    const was = pad.down;
    pad.left = dx < -0.3;
    pad.right = dx > 0.3;
    pad.up = dy < -0.55;
    pad.down = dy > 0.55;
    if (pad.down && !was) input.current.pressed.down = true;
    setKnob({ x: dx, y: dy });
  };
  const onPad = (e) => {
    const r = padRef.current.getBoundingClientRect();
    const dx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const dy = ((e.clientY - r.top) / r.height - 0.5) * 2;
    const m = Math.hypot(dx, dy);
    const k = m > 1 ? 1 / m : 1;
    setPad(dx * k, dy * k);
  };
  const btn = (name, label, cls = "") => (
    <button
      className={`tl-tbtn ${cls}`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const P = input.current.pressed;
        if (name === "jump") { P.jump = true; P.jumpOther = true; input.current.held.touchJump = true; }
        if (name === "spit") P.spit = true;
        if (name === "act") { P.act = true; if (input.current.pad.down) P.down = true; }
      }}
      onPointerUp={() => { if (name === "jump") input.current.held.touchJump = false; }}
      onPointerCancel={() => { if (name === "jump") input.current.held.touchJump = false; }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
  useEffect(() => {
    const inp = input.current;
    return () => {
      inp.pad.left = inp.pad.right = inp.pad.up = inp.pad.down = false;
      inp.held.touchJump = false;
    };
  }, [input]);
  return (
    <div className="tl-touch">
      <div
        ref={padRef}
        className="tl-pad"
        onPointerDown={(e) => { e.preventDefault(); padPtr.current = e.pointerId; e.currentTarget.setPointerCapture?.(e.pointerId); onPad(e); }}
        onPointerMove={(e) => { if (padPtr.current === e.pointerId) onPad(e); }}
        onPointerUp={(e) => { if (padPtr.current === e.pointerId) { padPtr.current = null; setPad(0, 0); } }}
        onPointerCancel={() => { padPtr.current = null; setPad(0, 0); }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="tl-pad-arrow l">◀</span>
        <span className="tl-pad-arrow r">▶</span>
        <span className="tl-pad-arrow u">▲</span>
        <span className="tl-pad-arrow d">▼</span>
        <span className="tl-knob" style={{ transform: `translate(${knob.x * 34}px, ${knob.y * 34}px)` }} />
      </div>
      <div className="tl-tbtns">
        {btn("spit", "SPIT", "spit")}
        {btn("act", act ? act.toUpperCase() : "MIX", `act ${act ? "ready" : ""}`)}
        {btn("jump", "JUMP", "jump")}
      </div>
    </div>
  );
}
