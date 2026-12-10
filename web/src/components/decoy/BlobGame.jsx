import { useEffect, useRef, useState } from "react";

// Schlorp the Blob: you are a jelly blob. Slurp blobs smaller than you to
// grow, avoid bigger ones. Steer with the mouse / a finger (the blob follows
// the pointer) or with the arrow keys / WASD. Grow big enough and the world
// zooms out: next level. Best score is kept on this device.
const BEST_KEY = "schlorp_blob_best";
const EDIBLE = ["#34d399", "#22d3ee", "#a3e635", "#60a5fa"];
const DANGER = ["#fb7185", "#f97316", "#e879f9"];

function rand(a, b) { return a + Math.random() * (b - a); }

export default function BlobGame() {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const gameRef = useRef(null);
  const [hud, setHud] = useState({ score: 0, level: 1, state: "ready" });
  const [best, setBest] = useState(() => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } });

  const newGame = () => {
    const c = canvasRef.current;
    const W = c ? c.width / (window.devicePixelRatio || 1) : 600;
    const H = c ? c.height / (window.devicePixelRatio || 1) : 400;
    // Everything scales with the screen, so a big monitor isn't an empty field.
    const S = Math.max(0.7, Math.min(W, H) / 480);
    gameRef.current = {
      W, H, S,
      p: { x: W / 2, y: H / 2, r: 14 * S, vx: 0, vy: 0 },
      blobs: [], pops: [], target: null, keys: new Set(),
      score: 0, level: 1, state: "playing", spawnIn: 0, t: 0,
    };
    setHud({ score: 0, level: 1, state: "playing" });
  };

  // Size the canvas to its box (crisp on high-DPI screens).
  useEffect(() => {
    const wrap = wrapRef.current, c = canvasRef.current;
    if (!wrap || !c) return undefined;
    const fit = () => {
      const w = Math.max(240, wrap.clientWidth);
      const h = Math.max(240, wrap.clientHeight);
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      c.style.width = `${w}px`; c.style.height = `${h}px`;
      const g = gameRef.current;
      if (g) { g.W = w; g.H = h; g.p.x = Math.min(g.p.x, w); g.p.y = Math.min(g.p.y, h); }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // Main loop.
  useEffect(() => {
    if (!gameRef.current) {
      newGame();
      gameRef.current.state = "ready";
      setHud((h) => ({ ...h, state: "ready" }));
    }
    let raf = 0, last = performance.now();
    const spawn = (g) => {
      const side = Math.floor(Math.random() * 4);
      // Sizes around the player's: mostly edible, some dangerous.
      const big = Math.random() < 0.28 + Math.min(0.12, g.level * 0.02);
      const r = big ? g.p.r * rand(1.1, 1.8) : g.p.r * rand(0.3, 0.85);
      const speed = rand(30, 70) * g.S * (big ? 0.8 : 1) * (1 + g.level * 0.06);
      let x, y;
      if (side === 0) { x = -r; y = rand(0, g.H); } else if (side === 1) { x = g.W + r; y = rand(0, g.H); }
      else if (side === 2) { x = rand(0, g.W); y = -r; } else { x = rand(0, g.W); y = g.H + r; }
      const ang = Math.atan2(rand(g.H * 0.2, g.H * 0.8) - y, rand(g.W * 0.2, g.W * 0.8) - x) + rand(-0.4, 0.4);
      const pal = big ? DANGER : EDIBLE;
      g.blobs.push({ x, y, r, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, color: pal[Math.floor(Math.random() * pal.length)], ph: rand(0, 6.28) });
    };
    const drawBlob = (ctx, x, y, r, color, t, ph, eyes) => {
      ctx.beginPath();
      const n = 18;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const rr = r * (1 + 0.06 * Math.sin(a * 3 + t * 3 + ph) + 0.04 * Math.sin(a * 5 - t * 2 + ph));
        const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.9;
      ctx.fill();
      ctx.globalAlpha = 1;
      // shine
      ctx.beginPath();
      ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.22, r * 0.14, -0.6, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,.45)";
      ctx.fill();
      if (eyes) {
        const look = eyes;
        for (const s of [-1, 1]) {
          ctx.beginPath(); ctx.arc(x + s * r * 0.3, y - r * 0.05, r * 0.2, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
          ctx.beginPath(); ctx.arc(x + s * r * 0.3 + look.x * r * 0.08, y - r * 0.05 + look.y * r * 0.08, r * 0.1, 0, Math.PI * 2); ctx.fillStyle = "#111827"; ctx.fill();
        }
      }
    };
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const g = gameRef.current, c = canvasRef.current;
      if (!g || !c) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      g.t += dt;
      const ctx = c.getContext("2d");
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // background
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, g.W, g.H);
      ctx.strokeStyle = "rgba(148,163,184,.08)";
      ctx.lineWidth = 1;
      for (let x = 0; x < g.W; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, g.H); ctx.stroke(); }
      for (let y = 0; y < g.H; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(g.W, y); ctx.stroke(); }

      if (g.state === "playing") {
        // Steering: pointer target or keys.
        const p = g.p;
        let ax = 0, ay = 0;
        if (g.keys.size) {
          if (g.keys.has("l")) ax -= 1; if (g.keys.has("r")) ax += 1;
          if (g.keys.has("u")) ay -= 1; if (g.keys.has("d")) ay += 1;
          const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m;
          g.target = null;
        } else if (g.target) {
          const dx = g.target.x - p.x, dy = g.target.y - p.y, d = Math.hypot(dx, dy);
          if (d > 4) { ax = dx / d * Math.min(1, d / (60 * g.S)); ay = dy / d * Math.min(1, d / (60 * g.S)); }
        }
        const maxV = (190 * g.S) / Math.sqrt(p.r / (14 * g.S));
        p.vx += (ax * maxV - p.vx) * Math.min(1, dt * 6);
        p.vy += (ay * maxV - p.vy) * Math.min(1, dt * 6);
        p.x = Math.min(g.W - p.r * 0.5, Math.max(p.r * 0.5, p.x + p.vx * dt));
        p.y = Math.min(g.H - p.r * 0.5, Math.max(p.r * 0.5, p.y + p.vy * dt));

        g.spawnIn -= dt;
        if (g.spawnIn <= 0 && g.blobs.length < 16 + g.level * 2) { spawn(g); g.spawnIn = rand(0.35, 0.9) / (1 + g.level * 0.1); }

        for (let i = g.blobs.length - 1; i >= 0; i--) {
          const b = g.blobs[i];
          b.x += b.vx * dt; b.y += b.vy * dt;
          if (b.x < -b.r * 3 || b.x > g.W + b.r * 3 || b.y < -b.r * 3 || b.y > g.H + b.r * 3) { g.blobs.splice(i, 1); continue; }
          const d = Math.hypot(b.x - p.x, b.y - p.y);
          if (d < p.r + b.r * 0.6) {
            if (b.r < p.r * 0.95) {
              // Schlorp: area adds up.
              p.r = Math.sqrt(p.r * p.r + b.r * b.r * 0.6);
              g.score += Math.round(b.r * 2);
              g.pops.push({ x: b.x, y: b.y, r: b.r, color: b.color, t: 0 });
              g.blobs.splice(i, 1);
            } else if (d < p.r * 0.7 + b.r * 0.7) {
              g.state = "over";
              g.pops.push({ x: p.x, y: p.y, r: p.r, color: "#c4b5fd", t: 0 });
              if (g.score > best) { setBest(g.score); try { localStorage.setItem(BEST_KEY, String(g.score)); } catch {} }
            }
          }
        }
        // Big enough: zoom out (everything shrinks), next level.
        if (p.r > Math.min(g.W, g.H) / 7) {
          const k = 0.5;
          p.r *= k;
          for (const b of g.blobs) { b.r *= k; b.x = p.x + (b.x - p.x) * k; b.y = p.y + (b.y - p.y) * k; }
          g.level += 1;
          g.score += 100 * g.level;
        }
        setHudThrottled(g);
      }
      // draw blobs
      for (const b of g.blobs) drawBlob(ctx, b.x, b.y, b.r, b.color, g.t, b.ph, null);
      // pops (slurp rings)
      for (let i = g.pops.length - 1; i >= 0; i--) {
        const q = g.pops[i];
        q.t += dt;
        if (q.t > 0.35) { g.pops.splice(i, 1); continue; }
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (1 + q.t * 3), 0, Math.PI * 2);
        ctx.strokeStyle = q.color; ctx.globalAlpha = 1 - q.t / 0.35; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
      }
      if (g.state !== "over") {
        const sp = Math.hypot(g.p.vx, g.p.vy) || 1;
        drawBlob(ctx, g.p.x, g.p.y, g.p.r, "#a78bfa", g.t, 0, { x: g.p.vx / sp, y: g.p.vy / sp });
      }
    };
    let hudAt = 0;
    const setHudThrottled = (g) => {
      const now = performance.now();
      if (now - hudAt < 120 && g.state === "playing") return;
      hudAt = now;
      setHud({ score: g.score, level: g.level, state: g.state });
    };
    raf = requestAnimationFrame(frame);
    const onVis = () => { last = performance.now(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", onVis); };
  }, [best]);

  // Keys (only while the page has no text field focused).
  useEffect(() => {
    const map = { ArrowLeft: "l", a: "l", A: "l", ArrowRight: "r", d: "r", D: "r", ArrowUp: "u", w: "u", W: "u", ArrowDown: "d", s: "d", S: "d" };
    const typing = (e) => { const t = e.target; return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable); };
    const down = (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const g = gameRef.current;
      if (!g) return;
      if ((e.key === " " || e.key === "Enter") && g.state !== "playing") { e.preventDefault(); newGame(); return; }
      const k = map[e.key];
      if (!k) return;
      e.preventDefault();
      if (g.state === "ready") { g.state = "playing"; setHud((h) => ({ ...h, state: "playing" })); }
      g.keys.add(k);
    };
    const up = (e) => { const k = map[e.key]; const g = gameRef.current; if (k && g) g.keys.delete(k); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);

  const pointer = (e) => {
    const g = gameRef.current, c = canvasRef.current;
    if (!g || !c) return;
    const r = c.getBoundingClientRect();
    g.target = { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e) => {
    const g = gameRef.current;
    if (!g) return;
    if (g.state === "ready") { g.state = "playing"; setHud((h) => ({ ...h, state: "playing" })); }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    pointer(e);
  };

  return (
    <div data-testid="decoy-blob" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, fontSize: 13, color: "var(--muted)" }}>
        <span><strong style={{ color: "var(--text)" }}>{hud.score}</strong> pts</span>
        <span>Level <strong style={{ color: "var(--text)" }}>{hud.level}</strong></span>
        <span>Best <strong style={{ color: "var(--text)" }}>{Math.max(best, hud.score)}</strong></span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={newGame}><i className="bi bi-arrow-counterclockwise" /> New game</button>
      </div>
      <div ref={wrapRef} style={{ position: "relative", flex: 1, minHeight: 0, borderRadius: 14, overflow: "hidden", border: "1px solid var(--border)" }}>
        <canvas ref={canvasRef} data-testid="decoy-blob-canvas"
          onPointerDown={onDown} onPointerMove={(e) => { if (e.pointerType === "mouse" || e.buttons) pointer(e); }}
          style={{ position: "absolute", inset: 0, display: "block", touchAction: "none", cursor: "crosshair" }} />
        {hud.state !== "playing" && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(15,23,42,.55)", color: "#fff", textAlign: "center", padding: 20 }}>
            <div>
              <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.02em" }}>{hud.state === "over" ? "Schlorped!" : "Schlorp the Blob"}</div>
              <div style={{ fontSize: 13, opacity: 0.85, marginTop: 6, maxWidth: 320 }}>
                {hud.state === "over" ? `You scored ${hud.score}. A bigger blob got you.` : "Slurp up smaller blobs to grow. Stay away from bigger ones. Move with your finger, the mouse or the arrow keys."}
              </div>
              <button type="button" className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => { newGame(); }}>{hud.state === "over" ? "Play again" : "Play"}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
