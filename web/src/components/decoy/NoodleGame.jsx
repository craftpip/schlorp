import { useEffect, useMemo, useRef, useState } from "react";

// Noodle Schlorp: one long noodle, one grid. Starting from the bowl, drag
// (or tap cell by cell) to lay the noodle over every open square exactly
// once. Drag back to undo. Every level is generated from a real path, so it
// always has a solution. Level is kept on this device.
const LEVEL_KEY = "schlorp_noodle_level";

function sizeFor(level) { return Math.min(8, 4 + Math.ceil(level / 3)); }

// A random self-avoiding walk (Warnsdorff-style: prefer cells with fewer
// free neighbours, ties random). Cells it never visits become walls.
function generate(n) {
  const idx = (x, y) => y * n + x;
  let bestWalk = null;
  for (let attempt = 0; attempt < 300; attempt++) {
    const seen = new Uint8Array(n * n);
    let x = Math.floor(Math.random() * n), y = Math.floor(Math.random() * n);
    const walk = [[x, y]];
    seen[idx(x, y)] = 1;
    for (;;) {
      const nb = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n && !seen[idx(a, b)]);
      if (!nb.length) break;
      const free = (a, b) => [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]].filter(([c, d]) => c >= 0 && d >= 0 && c < n && d < n && !seen[idx(c, d)]).length;
      nb.sort(() => Math.random() - 0.5);
      nb.sort((p, q) => free(p[0], p[1]) - free(q[0], q[1]) + (Math.random() < 0.2 ? Math.random() - 0.5 : 0));
      [x, y] = nb[0];
      seen[idx(x, y)] = 1;
      walk.push([x, y]);
    }
    if (!bestWalk || walk.length > bestWalk.length) bestWalk = walk;
    // Good puzzle: most of the grid, but leave a few walls for shape.
    const ratio = walk.length / (n * n);
    if (ratio >= 0.82 && ratio <= 0.95) { bestWalk = walk; break; }
  }
  const open = new Set(bestWalk.map(([a, b]) => `${a},${b}`));
  return { n, start: bestWalk[0], open, total: bestWalk.length };
}

export default function NoodleGame() {
  const [level, setLevel] = useState(() => { try { return Math.max(1, Number(localStorage.getItem(LEVEL_KEY)) || 1); } catch { return 1; } });
  const [seed, setSeed] = useState(0);
  const puzzle = useMemo(() => generate(sizeFor(level)), [level, seed]);
  const [path, setPath] = useState(() => [puzzle.start]);
  const pathRef = useRef(path);
  pathRef.current = path;
  const gridRef = useRef(null);
  // Board sized from the space the screen gives the game.
  const areaRef = useRef(null);
  const [boardPx, setBoardPx] = useState(360);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return undefined;
    const fit = () => setBoardPx(Math.max(160, Math.floor(Math.min(el.clientWidth - 20, el.clientHeight - 20, 900))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const draggingRef = useRef(false);

  useEffect(() => { setPath([puzzle.start]); }, [puzzle]);
  useEffect(() => { try { localStorage.setItem(LEVEL_KEY, String(level)); } catch {} }, [level]);

  const won = path.length === puzzle.total;
  const key = (c) => `${c[0]},${c[1]}`;

  // Step onto cell (x, y): extend, undo by stepping back, or cut the
  // noodle back to a cell it already covers.
  const stepTo = (x, y) => {
    if (won) return;
    const p = pathRef.current;
    const k = `${x},${y}`;
    if (!puzzle.open.has(k)) return;
    const at = p.findIndex((c) => key(c) === k);
    if (at !== -1) {
      if (at !== p.length - 1) setPath(p.slice(0, at + 1));
      return;
    }
    const [hx, hy] = p[p.length - 1];
    if (Math.abs(hx - x) + Math.abs(hy - y) !== 1) return;
    setPath([...p, [x, y]]);
  };
  const cellFromPoint = (e) => {
    const g = gridRef.current;
    if (!g) return null;
    const r = g.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * puzzle.n);
    const y = Math.floor(((e.clientY - r.top) / r.height) * puzzle.n);
    if (x < 0 || y < 0 || x >= puzzle.n || y >= puzzle.n) return null;
    return [x, y];
  };

  const n = puzzle.n;
  const cellPx = `${Math.floor(boardPx / n)}px`;
  const pts = path.map(([x, y]) => `${x + 0.5},${y + 0.5}`).join(" ");
  const head = path[path.length - 1];

  return (
    <div data-testid="decoy-noodle" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, fontSize: 13, color: "var(--muted)" }}>
        <span>Level <strong style={{ color: "var(--text)" }}>{level}</strong></span>
        <span><strong style={{ color: "var(--text)" }}>{path.length}</strong> / {puzzle.total} squares</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn-sm btn-outline-secondary" disabled={path.length < 2 || won} onClick={() => setPath((p) => (p.length > 1 ? p.slice(0, -1) : p))}><i className="bi bi-arrow-90deg-left" /> Undo</button>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setPath([puzzle.start])}><i className="bi bi-arrow-counterclockwise" /> Restart</button>
      </div>
      <div ref={areaRef} style={{ flex: 1, minHeight: 0, display: "flex", justifyContent: "center", alignItems: "center" }}>
        <div style={{ position: "relative", padding: 8, borderRadius: 16, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
          <div ref={gridRef} data-testid="decoy-noodle-grid"
            onPointerDown={(e) => { draggingRef.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} const c = cellFromPoint(e); if (c) stepTo(c[0], c[1]); }}
            onPointerMove={(e) => { if (!draggingRef.current) return; const c = cellFromPoint(e); if (c) stepTo(c[0], c[1]); }}
            onPointerUp={() => { draggingRef.current = false; }}
            onPointerCancel={() => { draggingRef.current = false; }}
            style={{ position: "relative", display: "grid", gridTemplateColumns: `repeat(${n}, ${cellPx})`, gridTemplateRows: `repeat(${n}, ${cellPx})`, gap: 0, touchAction: "none", userSelect: "none", cursor: won ? "default" : "pointer" }}>
            {Array.from({ length: n * n }, (_, i) => {
              const x = i % n, y = Math.floor(i / n);
              const k = `${x},${y}`;
              const isOpen = puzzle.open.has(k);
              const isStart = puzzle.start[0] === x && puzzle.start[1] === y;
              const covered = path.some((c) => c[0] === x && c[1] === y);
              return (
                <div key={k} data-testid={isOpen ? "decoy-noodle-cell" : "decoy-noodle-wall"} data-x={x} data-y={y}
                  style={{ position: "relative", display: "grid", placeItems: "center", margin: 2, borderRadius: 8, background: isOpen ? "var(--surface)" : "transparent", boxShadow: isOpen ? "inset 0 0 0 1px var(--border)" : "none" }}>
                  {isOpen && !covered && <span style={{ width: "22%", height: "22%", borderRadius: "50%", background: "rgba(250,204,21,.45)" }} />}
                  {isStart && <i className="bi bi-cup-hot" style={{ position: "absolute", fontSize: `calc(${cellPx} * 0.42)`, color: "#f59e0b", pointerEvents: "none", opacity: path.length > 1 ? 0.35 : 1, zIndex: 1 }} />}
                </div>
              );
            })}
            <svg viewBox={`0 0 ${n} ${n}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
              {path.length > 1 && (
                <>
                  <polyline points={pts} fill="none" stroke="#b45309" strokeWidth="0.42" strokeLinecap="round" strokeLinejoin="round" />
                  <polyline points={pts} fill="none" stroke="#fbbf24" strokeWidth="0.32" strokeLinecap="round" strokeLinejoin="round" />
                  <polyline points={pts} fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="0.07" strokeLinecap="round" strokeLinejoin="round" transform="translate(-0.05,-0.05)" />
                </>
              )}
              {path.length > 1 && <circle cx={head[0] + 0.5} cy={head[1] + 0.5} r="0.2" fill="#fbbf24" stroke="#b45309" strokeWidth="0.05" />}
            </svg>
          </div>
          {won && (
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(15,23,42,.55)", borderRadius: 16, color: "#fff", textAlign: "center", padding: 16 }}>
              <div>
                <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.02em" }}>Schlorp! All slurped.</div>
                <div style={{ fontSize: 13, opacity: 0.85, marginTop: 6 }}>Level {level} done.</div>
                <button type="button" className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => setLevel((l) => l + 1)}>Next level</button>
              </div>
            </div>
          )}
        </div>
      </div>
      <div style={{ textAlign: "center", fontSize: 12, color: "var(--muted)", marginTop: 10 }}>
        Start at the cup and lay the noodle over every square once. Drag back to undo.
        <button type="button" className="btn btn-link btn-sm" style={{ fontSize: 12, padding: "0 6px" }} onClick={() => setSeed((s) => s + 1)}>New board</button>
      </div>
    </div>
  );
}
