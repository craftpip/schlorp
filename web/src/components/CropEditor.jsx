import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { isFullCrop } from "../lib/cropImage.js";

// Crop editor: always shows the ORIGINAL image with a draggable frame.
// Nothing is written to the file; onApply gets { x, y, w, h } in fractions of
// the image (or null for "the whole image" = no crop).
//   drag inside the frame = move · drag a handle = resize · drag outside = new frame
//   Enter = apply · Esc = cancel
const FULL = { x: 0, y: 0, w: 1, h: 1 };
const HANDLES = [
  ["nw", 0, 0], ["n", 0.5, 0], ["ne", 1, 0], ["e", 1, 0.5],
  ["se", 1, 1], ["s", 0.5, 1], ["sw", 0, 1], ["w", 0, 0.5],
];
const CURSOR = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" };
const clamp01 = (v) => Math.min(1, Math.max(0, v));

export default function CropEditor({ src, crop, onApply, onCancel }) {
  const [rect, setRect] = useState(() => (crop && !isFullCrop(crop) ? { x: crop.x, y: crop.y, w: crop.w, h: crop.h } : FULL));
  const rectRef = useRef(rect);
  rectRef.current = rect;
  const [nat, setNat] = useState(null); // original size in px
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const stageRef = useRef(null);
  const boxRef = useRef(null);
  const dragRef = useRef(null);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const apply = useCallback(() => {
    const r = rectRef.current;
    onApply(isFullCrop(r) ? null : r);
  }, [onApply]);

  // The viewer underneath has its own shortcuts: swallow every key here.
  useEffect(() => {
    const down = (e) => {
      e.stopImmediatePropagation();
      if (e.key === "Enter") { e.preventDefault(); apply(); }
      else if (e.key === "Escape") { e.preventDefault(); onCancel(); }
      else if (!e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
    };
    const up = (e) => e.stopImmediatePropagation();
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    return () => { window.removeEventListener("keydown", down, true); window.removeEventListener("keyup", up, true); };
  }, [apply, onCancel]);

  // Image box: the original, fitted inside the stage.
  const box = (() => {
    if (!nat || !stage.w || !stage.h) return null;
    const s = Math.min(stage.w / nat.w, stage.h / nat.h);
    return { w: Math.max(1, nat.w * s), h: Math.max(1, nat.h * s) };
  })();

  const coarse = (() => { try { return !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); } catch { return false; } })();
  const pointAt = (e) => {
    const b = boxRef.current.getBoundingClientRect();
    return { x: clamp01((e.clientX - b.left) / b.width), y: clamp01((e.clientY - b.top) / b.height), bw: b.width, bh: b.height };
  };
  // Nearest handle to the pointer within `radius` screen px (fingers rarely
  // land on the dot itself). Corners win ties over edge middles.
  const nearestHandle = (e, radius) => {
    const b = boxRef.current.getBoundingClientRect();
    const r = rectRef.current;
    let best = null, bestD = radius;
    for (const [id, fx, fy] of HANDLES) {
      const hx = b.left + (r.x + r.w * fx) * b.width;
      const hy = b.top + (r.y + r.h * fy) * b.height;
      const d = Math.hypot(e.clientX - hx, e.clientY - hy) - (id.length === 2 ? 4 : 0);
      if (d <= bestD) { best = id; bestD = d; }
    }
    return best;
  };
  // Pointer handlers sit on the whole area around the image, so a handle on
  // the image's edge can be grabbed from outside it too.
  const onDown = (e) => {
    if (e.button != null && e.button !== 0) return;
    if (!boxRef.current) return;
    e.preventDefault();
    const p = pointAt(e);
    const r = rectRef.current;
    const touch = coarse || e.pointerType === "touch" || e.pointerType === "pen";
    const handle = (e.target && e.target.getAttribute ? e.target.getAttribute("data-handle") : null) || nearestHandle(e, touch ? 40 : 14);
    const inside = p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    // Grabbed near (not on) a handle: keep that offset so the edge doesn't
    // jump under the finger.
    const hf = handle && HANDLES.find((h) => h[0] === handle);
    const off = hf ? { x: r.x + r.w * hf[1] - p.x, y: r.y + r.h * hf[2] - p.y } : { x: 0, y: 0 };
    dragRef.current = handle
      ? { mode: handle, start: p, rect: r, off }
      : inside && !isFullCrop(r) ? { mode: "move", start: p, rect: r } : { mode: "new", start: p, rect: r };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
  };
  const onMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const p = pointAt(e);
    // Smallest frame: 12 screen px, never under 1% of a side.
    const minW = Math.min(1, Math.max(0.01, 12 / p.bw)), minH = Math.min(1, Math.max(0.01, 12 / p.bh));
    const r0 = d.rect;
    if (d.mode === "move") {
      const x = Math.min(1 - r0.w, Math.max(0, r0.x + (p.x - d.start.x)));
      const y = Math.min(1 - r0.h, Math.max(0, r0.y + (p.y - d.start.y)));
      setRect({ x, y, w: r0.w, h: r0.h });
      return;
    }
    if (d.mode === "new") {
      const x0 = Math.min(d.start.x, p.x), y0 = Math.min(d.start.y, p.y);
      const w = Math.abs(p.x - d.start.x), h = Math.abs(p.y - d.start.y);
      if (w < minW || h < minH) return; // a plain click keeps the frame
      setRect({ x: x0, y: y0, w, h });
      return;
    }
    let l = r0.x, t = r0.y, r = r0.x + r0.w, b = r0.y + r0.h;
    const hx = clamp01(p.x + (d.off ? d.off.x : 0)), hy = clamp01(p.y + (d.off ? d.off.y : 0));
    if (d.mode.includes("w")) l = Math.min(hx, r - minW);
    if (d.mode.includes("e")) r = Math.max(hx, l + minW);
    if (d.mode.includes("n")) t = Math.min(hy, b - minH);
    if (d.mode.includes("s")) b = Math.max(hy, t + minH);
    setRect({ x: clamp01(l), y: clamp01(t), w: Math.min(1, r - l), h: Math.min(1, b - t) });
  };
  const onUp = (e) => {
    dragRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
  };

  const hs = coarse ? 44 : 16; // handle hit size
  const dot = coarse ? 18 : 10; // drawn handle size
  const pxW = nat ? Math.max(1, Math.round(rect.w * nat.w)) : 0;
  const pxH = nat ? Math.max(1, Math.round(rect.h * nat.h)) : 0;
  const full = isFullCrop(rect);
  const btn = { padding: "6px 14px", fontSize: 13, borderRadius: 8, border: "1px solid rgba(255,255,255,.2)", background: "rgba(255,255,255,.08)", color: "#fff", cursor: "pointer" };

  return (
    <div data-testid="crop-editor" role="dialog" aria-label="Crop image"
      onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}
      style={{ position: "fixed", inset: 0, zIndex: 100000, background: "rgba(0,0,0,.94)", display: "flex", flexDirection: "column", userSelect: "none", WebkitUserSelect: "none" }}>
      <div style={{ padding: "10px 14px", color: "#fff", fontSize: 13, display: "flex", alignItems: "center", gap: 10, flex: "0 0 auto" }}>
        <i className="bi bi-crop" />
        <strong>Crop</strong>
        <span style={{ color: "rgba(255,255,255,.6)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Drag to choose the part to keep. The original file is not changed.</span>
        <span style={{ flex: 1 }} />
        {nat && <span data-testid="crop-size" style={{ color: "rgba(255,255,255,.75)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{pxW} × {pxH}</span>}
      </div>
      <div data-testid="crop-area" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        style={{ flex: 1, minHeight: 0, display: "flex", padding: coarse ? "16px 26px" : "0 18px", overflow: "hidden", touchAction: "none" }}>
      <div ref={stageRef} style={{ flex: 1, minWidth: 0, minHeight: 0, position: "relative", display: "grid", placeItems: "center" }}>
        <div ref={boxRef} data-testid="crop-box"
          style={{ position: "relative", width: box ? box.w : 0, height: box ? box.h : 0, touchAction: "none", cursor: "crosshair" }}>
          <img data-testid="crop-original" src={src} alt="" draggable={false}
            onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", maxWidth: "none", display: "block", pointerEvents: "none" }} />
          {box && (
            <div data-testid="crop-frame"
              style={{ position: "absolute", left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%`, boxShadow: "0 0 0 9999px rgba(0,0,0,.62)", outline: "1px solid #fff", cursor: full ? "crosshair" : "move" }}>
              {[1, 2].map((i) => <span key={`v${i}`} style={{ position: "absolute", top: 0, bottom: 0, left: `${(i * 100) / 3}%`, width: 1, background: "rgba(255,255,255,.3)", pointerEvents: "none" }} />)}
              {[1, 2].map((i) => <span key={`h${i}`} style={{ position: "absolute", left: 0, right: 0, top: `${(i * 100) / 3}%`, height: 1, background: "rgba(255,255,255,.3)", pointerEvents: "none" }} />)}
              {HANDLES.map(([id, fx, fy]) => (
                <span key={id} data-handle={id} data-testid={`crop-handle-${id}`}
                  style={{ position: "absolute", left: `calc(${fx * 100}% - ${hs / 2}px)`, top: `calc(${fy * 100}% - ${hs / 2}px)`, width: hs, height: hs, display: "grid", placeItems: "center", cursor: CURSOR[id], touchAction: "none" }}>
                  <span style={{ width: dot, height: dot, background: "#fff", border: "1px solid rgba(0,0,0,.6)", borderRadius: coarse ? "50%" : 2, boxShadow: coarse ? "0 0 0 2px rgba(0,0,0,.35)" : "none", pointerEvents: "none" }} />
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      </div>
      <div style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end", flex: "0 0 auto" }}>
        {crop && (
          <button type="button" data-testid="crop-revert" onClick={() => onApply(null)} title="Remove the crop and show the whole image again" style={btn}>
            <i className="bi bi-arrow-counterclockwise" /> Revert to original
          </button>
        )}
        <span style={{ flex: 1 }} />
        <button type="button" data-testid="crop-cancel" onClick={onCancel} style={btn}>Cancel <span style={{ opacity: 0.55, fontSize: 11 }}>Esc</span></button>
        <button type="button" data-testid="crop-apply" onClick={apply} style={{ ...btn, background: "#6366f1", borderColor: "transparent" }}>
          <i className="bi bi-check-lg" /> Apply crop <span style={{ opacity: 0.7, fontSize: 11 }}>Enter</span>
        </button>
      </div>
    </div>
  );
}
