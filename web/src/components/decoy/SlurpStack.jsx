import { useCallback, useEffect, useRef, useState } from "react";

// Slurp Stack: coloured drops keep falling into a glass. Tap a drop to
// schlorp it together with every touching drop of the same colour (3 or
// more). Bigger slurps score more. If any column overflows the glass, the
// round ends. Drops fall faster as you go. Best score kept on this device.
const COLS = 6;
const ROWS = 10;
const COLORS = ["#f472b6", "#38bdf8", "#facc15", "#4ade80", "#a78bfa"];
const BEST_KEY = "schlorp_stack_best";

const emptyGrid = () => Array.from({ length: COLS }, () => []); // grid[col] = colours, bottom first

function groupAt(grid, c, r) {
  const color = grid[c] && grid[c][r];
  if (color == null) return [];
  const seen = new Set();
  const out = [];
  const stack = [[c, r]];
  while (stack.length) {
    const [x, y] = stack.pop();
    const k = `${x},${y}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!grid[x] || grid[x][y] !== color) continue;
    out.push([x, y]);
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return out;
}

export default function SlurpStack() {
  const [grid, setGrid] = useState(() => {
    // Start with a few rows so there is something to slurp right away.
    const g = emptyGrid();
    for (let c = 0; c < COLS; c++) for (let i = 0; i < 3; i++) g[c].push(COLORS[Math.floor(Math.random() * 4)]);
    return g;
  });
  const [score, setScore] = useState(0);
  const [cleared, setCleared] = useState(0);
  const [state, setState] = useState("ready"); // ready | playing | over
  const [popping, setPopping] = useState(() => new Set());
  const [flash, setFlash] = useState(null); // { col, row } of a too-small tap
  const [best, setBest] = useState(() => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } });
  const [next, setNext] = useState(() => ({ col: Math.floor(Math.random() * COLS), color: COLORS[Math.floor(Math.random() * 4)] }));
  // Cells sized from the space the screen gives the game.
  const areaRef = useRef(null);
  const [cellPx, setCellPx] = useState(40);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return undefined;
    const fit = () => {
      const w = el.clientWidth, h = el.clientHeight;
      const byW = (w - 24) / COLS - 4;
      const byH = (h - 26 - 24) / ROWS - 4;
      setCellPx(Math.max(18, Math.floor(Math.min(byW, byH, 96))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const gridRef = useRef(grid);
  gridRef.current = grid;

  const colorsInPlay = Math.min(COLORS.length, 4 + Math.floor(cleared / 60));
  const interval = Math.max(380, 1100 - Math.floor(cleared / 10) * 40);

  const start = useCallback(() => {
    const g = emptyGrid();
    for (let c = 0; c < COLS; c++) for (let i = 0; i < 3; i++) g[c].push(COLORS[Math.floor(Math.random() * 4)]);
    setGrid(g); setScore(0); setCleared(0); setPopping(new Set()); setState("playing");
  }, []);

  // A drop falls into the glass every `interval` ms.
  useEffect(() => {
    if (state !== "playing") return undefined;
    const t = setInterval(() => {
      const col = next.col;
      if (gridRef.current[col].length >= ROWS) { setState("over"); return; }
      setGrid((g) => g.map((colArr, x) => (x === col ? [...colArr, next.color] : colArr)));
      setNext({ col: Math.floor(Math.random() * COLS), color: COLORS[Math.floor(Math.random() * colorsInPlay)] });
    }, interval);
    return () => clearInterval(t);
  }, [state, interval, next, colorsInPlay]);

  useEffect(() => {
    if (state === "over" && score > best) { setBest(score); try { localStorage.setItem(BEST_KEY, String(score)); } catch {} }
  }, [state, score, best]);

  const tap = (c, r) => {
    if (state === "ready") { setState("playing"); }
    if (state === "over" || popping.size) return;
    const g = gridRef.current;
    const grp = groupAt(g, c, r);
    if (grp.length < 3) { setFlash({ c, r }); setTimeout(() => setFlash(null), 250); return; }
    const keys = new Set(grp.map(([x, y]) => `${x},${y}`));
    setPopping(keys);
    setTimeout(() => {
      setGrid((cur) => cur.map((colArr, x) => colArr.filter((_, y) => !keys.has(`${x},${y}`))));
      setPopping(new Set());
      setScore((s) => s + grp.length * grp.length * 5);
      setCleared((n) => n + grp.length);
    }, 170);
  };

  const cell = `${cellPx}px`;
  return (
    <div data-testid="decoy-stack" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, fontSize: 13, color: "var(--muted)" }}>
        <span><strong style={{ color: "var(--text)" }}>{score}</strong> pts</span>
        <span>Slurped <strong style={{ color: "var(--text)" }}>{cleared}</strong></span>
        <span>Best <strong style={{ color: "var(--text)" }}>{Math.max(best, score)}</strong></span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={start}><i className="bi bi-arrow-counterclockwise" /> New game</button>
      </div>
      <div ref={areaRef} style={{ flex: 1, minHeight: 0, display: "flex", justifyContent: "center", alignItems: "center" }}>
        <div style={{ position: "relative" }}>
          {/* next drop, above its column */}
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${COLS}, ${cell})`, gap: 4, padding: "0 10px", height: 26 }}>
            {Array.from({ length: COLS }, (_, c) => (
              <div key={c} style={{ display: "grid", placeItems: "center" }}>
                {state === "playing" && next.col === c && <span style={{ width: 12, height: 16, borderRadius: "50% 50% 50% 50% / 60% 60% 40% 40%", background: next.color, opacity: 0.85 }} />}
              </div>
            ))}
          </div>
          {/* the glass */}
          <div data-testid="decoy-stack-glass" style={{ display: "grid", gridTemplateColumns: `repeat(${COLS}, ${cell})`, gridTemplateRows: `repeat(${ROWS}, ${cell})`, gap: 4, padding: 10, borderRadius: "6px 6px 22px 22px", border: "2px solid var(--border)", borderTop: "2px dashed rgba(248,113,113,.45)", background: "linear-gradient(180deg, var(--surface) 0%, var(--surface-2) 100%)" }}>
            {Array.from({ length: ROWS }, (_, rowFromTop) => {
              const r = ROWS - 1 - rowFromTop;
              return Array.from({ length: COLS }, (_, c) => {
                const color = grid[c][r];
                const k = `${c},${r}`;
                const pop = popping.has(k);
                const bad = flash && flash.c === c && flash.r === r;
                return (
                  <button key={k} type="button" data-testid="decoy-stack-cell" aria-label={color ? "drop" : "empty"}
                    onClick={() => color && tap(c, r)}
                    style={{ border: 0, padding: 0, borderRadius: "50%", background: color || "transparent", cursor: color ? "pointer" : "default", transform: pop ? "scale(0.1)" : bad ? "scale(0.85)" : "scale(1)", opacity: pop ? 0 : 1, transition: "transform .16s ease-in, opacity .16s ease-in", boxShadow: color ? "inset -4px -5px 0 rgba(0,0,0,.14), inset 4px 4px 0 rgba(255,255,255,.28)" : "none" }} />
                );
              });
            })}
          </div>
          {state !== "playing" && (
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(15,23,42,.55)", borderRadius: 18, color: "#fff", textAlign: "center", padding: 16 }}>
              <div>
                <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.02em" }}>{state === "over" ? "Glass overflowed" : "Slurp Stack"}</div>
                <div style={{ fontSize: 13, opacity: 0.85, marginTop: 6, maxWidth: 260 }}>
                  {state === "over" ? `You scored ${score} and slurped ${cleared} drops.` : "Tap a drop to slurp it with every touching drop of the same colour (3 or more). Don't let the glass overflow."}
                </div>
                <button type="button" className="btn btn-primary" style={{ marginTop: 14 }} onClick={start}>{state === "over" ? "Play again" : "Play"}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
