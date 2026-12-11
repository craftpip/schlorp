// Gut Feeling: all art is drawn in code. Every draw function works around the
// origin (0,0) at a size r (roughly the radius in pixels) so the same art is
// used in the stomach, on the outside menu cards and in the journal.

export const TAU = Math.PI * 2;
export const INK = "#3b0d2e"; // outline colour for everything
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

export function rr(ctx, x, y, w, h, r) {
  // Shrinking things (draining bars, closing panels) can reach w/h <= 0:
  // canvas throws on a negative radius, so clamp everything.
  w = Math.max(0, w); h = Math.max(0, h);
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function ball(ctx, x, y, r, light, dark, lw) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, light); g.addColorStop(1, dark);
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = g; ctx.fill();
  if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke(); }
}
function shine(ctx, x, y, rx, ry, a = 0.75, rot = -0.5) {
  ctx.save();
  ctx.fillStyle = `rgba(255,255,255,${a})`;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); ctx.fill();
  ctx.restore();
}
function fillStroke(ctx, fill, lw) {
  ctx.fillStyle = fill; ctx.fill();
  if (lw) { ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.lineJoin = "round"; ctx.stroke(); }
}
function lg(ctx, y0, y1, a, b) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, a); g.addColorStop(1, b); return g;
}
// ---------------------------------------------------------------- things
export function drawThing(ctx, id, r, t = 0) {
  const lw = Math.max(1, r * 0.13);
  ctx.save();
  switch (id) {
    case "berry": {
      const s = r * 0.56;
      [[-0.45, 0.3], [0.45, 0.3], [0, -0.35]].forEach(([x, y]) => {
        ball(ctx, x * r, y * r, s, "#d8b4fe", "#6d28d9", lw);
        shine(ctx, x * r - s * 0.35, y * r - s * 0.35, s * 0.28, s * 0.16);
      });
      ctx.beginPath(); ctx.ellipse(r * 0.25, -r * 0.85, r * 0.32, r * 0.14, -0.6, 0, TAU);
      fillStroke(ctx, "#4ade80", lw * 0.7);
      break;
    }
    case "bugbit": {
      ctx.fillStyle = "rgba(186,230,253,0.75)"; ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.6;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * r * 0.35, -r * 0.45, r * 0.55, r * 0.25, s * 0.6, 0, TAU); ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-r * 0.8, r * 0.1); ctx.lineTo(-r * 0.2, -r * 0.55); ctx.lineTo(r * 0.7, -r * 0.2); ctx.lineTo(r * 0.8, r * 0.45); ctx.lineTo(-r * 0.3, r * 0.75); ctx.closePath();
      fillStroke(ctx, lg(ctx, -r, r, "#bef264", "#4d7c0f"), lw);
      ctx.strokeStyle = "rgba(59,13,46,0.5)"; ctx.lineWidth = lw * 0.6;
      ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.1); ctx.lineTo(r * 0.4, r * 0.3); ctx.stroke();
      shine(ctx, -r * 0.15, -r * 0.2, r * 0.2, r * 0.1, 0.6);
      break;
    }
    case "sweet": {
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.bezierCurveTo(r * 0.6, -r * 0.4, r * 1.0, r * 0.1, r * 0.8, r * 0.55);
      ctx.bezierCurveTo(r * 0.6, r * 0.95, -r * 0.6, r * 0.95, -r * 0.8, r * 0.55);
      ctx.bezierCurveTo(-r, r * 0.1, -r * 0.6, -r * 0.4, 0, -r);
      ctx.closePath();
      fillStroke(ctx, lg(ctx, -r, r, "#fde68a", "#d97706"), lw);
      shine(ctx, -r * 0.3, -r * 0.1, r * 0.18, r * 0.35, 0.8, 0.2);
      ctx.beginPath(); ctx.arc(r * 0.35, r * 0.35, r * 0.1, 0, TAU); ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.fill();
      break;
    }
    case "fishbit": {
      ctx.beginPath(); ctx.moveTo(r * 0.45, 0); ctx.lineTo(r * 1.0, -r * 0.55); ctx.lineTo(r * 0.9, r * 0.55); ctx.closePath();
      fillStroke(ctx, "#7dd3fc", lw);
      ctx.beginPath(); ctx.ellipse(-r * 0.1, 0, r * 0.75, r * 0.5, 0, 0, TAU);
      fillStroke(ctx, lg(ctx, -r * 0.5, r * 0.5, "#e0f2fe", "#3b82a6"), lw);
      ctx.beginPath(); ctx.ellipse(-r * 0.62, 0, r * 0.2, r * 0.42, 0, 0, TAU); ctx.fillStyle = "#fb7185"; ctx.fill();
      ctx.strokeStyle = "rgba(59,13,46,0.35)"; ctx.lineWidth = lw * 0.5;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-r * 0.15 + i * r * 0.22, 0, r * 0.3, -0.9, 0.9); ctx.stroke(); }
      shine(ctx, -r * 0.1, -r * 0.25, r * 0.3, r * 0.08, 0.7, 0);
      break;
    }
    case "shroom": {
      ctx.save(); ctx.shadowColor = "#5eead4"; ctx.shadowBlur = r * 0.8;
      ctx.beginPath(); rr(ctx, -r * 0.25, -r * 0.1, r * 0.5, r * 1.0, r * 0.2); fillStroke(ctx, "#fef3c7", lw);
      ctx.beginPath(); ctx.moveTo(-r, r * 0.05); ctx.bezierCurveTo(-r, -r * 1.05, r, -r * 1.05, r, r * 0.05); ctx.closePath();
      fillStroke(ctx, lg(ctx, -r, 0, "#99f6e4", "#0d9488"), lw);
      ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      for (const [x, y, s] of [[-0.45, -0.35, 0.16], [0.15, -0.6, 0.13], [0.5, -0.25, 0.12]]) { ctx.beginPath(); ctx.arc(x * r, y * r, s * r, 0, TAU); ctx.fill(); }
      break;
    }
    case "kelp": {
      ctx.lineCap = "round";
      const path = () => { ctx.beginPath(); for (let i = 0; i <= 12; i++) { const y = -r + (i / 12) * 2 * r; const x = Math.sin(i * 0.9 + t * 3) * r * 0.35; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } };
      path(); ctx.strokeStyle = INK; ctx.lineWidth = r * 0.62; ctx.stroke();
      path(); ctx.strokeStyle = "#22c55e"; ctx.lineWidth = r * 0.42; ctx.stroke();
      path(); ctx.strokeStyle = "rgba(220,252,231,0.6)"; ctx.lineWidth = r * 0.08; ctx.stroke();
      break;
    }
    case "jelly": {
      ctx.strokeStyle = "rgba(244,114,182,0.8)"; ctx.lineWidth = lw * 0.8; ctx.lineCap = "round";
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(i * r * 0.3, r * 0.1);
        ctx.quadraticCurveTo(i * r * 0.3 + Math.sin(t * 4 + i) * r * 0.3, r * 0.55, i * r * 0.32, r * 0.95); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(-r, r * 0.15); ctx.bezierCurveTo(-r, -r * 0.95, r, -r * 0.95, r, r * 0.15);
      ctx.quadraticCurveTo(0, r * 0.35, -r, r * 0.15); ctx.closePath();
      ctx.globalAlpha = 0.85; fillStroke(ctx, lg(ctx, -r, r * 0.2, "#fbcfe8", "#db2777"), lw); ctx.globalAlpha = 1;
      shine(ctx, -r * 0.35, -r * 0.4, r * 0.25, r * 0.12);
      break;
    }
    case "meat": {
      ctx.beginPath(); rr(ctx, r * 0.2, -r * 0.14, r * 0.75, r * 0.28, r * 0.1); fillStroke(ctx, "#fff7ed", lw * 0.8);
      ball(ctx, r * 0.95, -r * 0.18, r * 0.17, "#fff", "#fde7d0", lw * 0.6);
      ball(ctx, r * 0.95, r * 0.18, r * 0.17, "#fff", "#fde7d0", lw * 0.6);
      ctx.beginPath(); ctx.ellipse(-r * 0.2, 0, r * 0.72, r * 0.62, 0.2, 0, TAU);
      fillStroke(ctx, lg(ctx, -r * 0.6, r * 0.6, "#fca5a5", "#b91c1c"), lw);
      ctx.strokeStyle = "rgba(255,240,240,0.7)"; ctx.lineWidth = lw * 0.5;
      ctx.beginPath(); ctx.moveTo(-r * 0.6, -r * 0.1); ctx.quadraticCurveTo(-r * 0.2, -r * 0.4, r * 0.1, -r * 0.1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 0.5, r * 0.25); ctx.quadraticCurveTo(-r * 0.1, 0, r * 0.2, r * 0.3); ctx.stroke();
      shine(ctx, -r * 0.45, -r * 0.3, r * 0.18, r * 0.09);
      break;
    }
    case "coconut": {
      ball(ctx, 0, 0, r * 0.95, "#a16207", "#422006", lw);
      ctx.strokeStyle = "rgba(253,230,138,0.35)"; ctx.lineWidth = lw * 0.4;
      for (let i = 0; i < 9; i++) { const a = i * 0.7; ctx.beginPath(); ctx.arc(0, 0, r * (0.45 + (i % 3) * 0.15), a, a + 0.5); ctx.stroke(); }
      ctx.fillStyle = "#1c0a02";
      for (const [x, y] of [[-0.2, -0.45], [0.2, -0.45], [0, -0.15]]) { ctx.beginPath(); ctx.arc(x * r, y * r, r * 0.1, 0, TAU); ctx.fill(); }
      shine(ctx, -r * 0.4, -r * 0.4, r * 0.2, r * 0.1, 0.45);
      break;
    }
    case "spine": case "urchin": {
      const n = id === "urchin" ? 18 : 10;
      ctx.save(); ctx.shadowColor = "#a3e635"; ctx.shadowBlur = r * 0.5;
      ctx.beginPath();
      for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU + t * 0.3; const d = i % 2 ? r * 0.5 : r; ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
      ctx.closePath(); fillStroke(ctx, "#581c87", lw * 0.8); ctx.restore();
      ctx.fillStyle = "#bef264";
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU + t * 0.3; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92, r * 0.09, 0, TAU); ctx.fill(); }
      ball(ctx, 0, 0, r * 0.45, "#a855f7", "#3b0764", lw * 0.6);
      shine(ctx, -r * 0.15, -r * 0.18, r * 0.12, r * 0.07);
      break;
    }
    case "sting": {
      ctx.save(); ctx.shadowColor = "#e879f9"; ctx.shadowBlur = r * 0.8;
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) { const a = (i / 24) * TAU; const d = r * (0.85 + 0.12 * Math.sin(a * 5 + t * 5)); ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
      ctx.closePath(); fillStroke(ctx, lg(ctx, -r, r, "#f0abfc", "#a21caf"), lw); ctx.restore();
      ctx.fillStyle = "rgba(253,244,255,0.7)";
      for (const [x, y, s] of [[-0.3, 0.2, 0.15], [0.3, -0.2, 0.11], [0.15, 0.4, 0.08]]) { ctx.beginPath(); ctx.arc(x * r, y * r, s * r, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.7; ctx.lineCap = "round";
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * r * 0.35 - r * 0.1, -r * 0.3); ctx.lineTo(s * r * 0.35 + r * 0.1, -r * 0.1); ctx.moveTo(s * r * 0.35 + r * 0.1, -r * 0.3); ctx.lineTo(s * r * 0.35 - r * 0.1, -r * 0.1); ctx.stroke(); }
      break;
    }
    case "hook": {
      ctx.lineCap = "round";
      const p = () => { ctx.beginPath(); ctx.moveTo(r * 0.2, -r * 0.95); ctx.lineTo(r * 0.2, r * 0.25); ctx.arc(-r * 0.2, r * 0.25, r * 0.4, 0, Math.PI * 0.95); ctx.lineTo(-r * 0.45, -r * 0.1); };
      p(); ctx.strokeStyle = INK; ctx.lineWidth = r * 0.36; ctx.stroke();
      p(); ctx.strokeStyle = "#c2410c"; ctx.lineWidth = r * 0.2; ctx.stroke();
      ctx.beginPath(); ctx.arc(r * 0.2, -r * 0.95, r * 0.15, 0, TAU); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
      ctx.fillStyle = "#84cc16"; ctx.beginPath(); ctx.ellipse(-r * 0.2, r * 0.72, r * 0.1, r * 0.16, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(120,53,15,0.8)";
      for (const [x, y] of [[0.2, -0.4], [0.2, 0.05], [-0.4, 0.4]]) { ctx.beginPath(); ctx.arc(x * r, y * r, r * 0.07, 0, TAU); ctx.fill(); }
      break;
    }
    case "oil": {
      ctx.beginPath(); ctx.moveTo(0, -r);
      ctx.bezierCurveTo(r * 0.3, -r * 0.5, r * 0.85, -r * 0.05, r * 0.75, r * 0.4);
      ctx.arc(0, r * 0.35, r * 0.75, 0.05, Math.PI - 0.05);
      ctx.bezierCurveTo(-r * 0.85, -r * 0.05, -r * 0.3, -r * 0.5, 0, -r); ctx.closePath();
      fillStroke(ctx, lg(ctx, -r, r, "#57534e", "#0c0a09"), lw);
      const g = ctx.createLinearGradient(-r, 0, r, 0);
      g.addColorStop(0, "rgba(244,114,182,0.5)"); g.addColorStop(0.5, "rgba(163,230,53,0.5)"); g.addColorStop(1, "rgba(56,189,248,0.5)");
      ctx.beginPath(); ctx.ellipse(0, r * 0.3, r * 0.5, r * 0.18, Math.sin(t * 2) * 0.2, 0, TAU); ctx.fillStyle = g; ctx.fill();
      shine(ctx, -r * 0.3, -r * 0.05, r * 0.1, r * 0.25, 0.6, 0.3);
      break;
    }
    case "coin": {
      const sx = Math.abs(Math.cos(t * 3)) * 0.7 + 0.3;
      ctx.scale(sx, 1);
      ball(ctx, 0, 0, r, "#fef08a", "#ca8a04", lw);
      ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, TAU); ctx.strokeStyle = "rgba(146,64,14,0.6)"; ctx.lineWidth = lw * 0.7; ctx.stroke();
      ctx.fillStyle = "rgba(146,64,14,0.7)"; ctx.font = `900 ${r * 0.9}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("s", 0, r * 0.02);
      shine(ctx, -r * 0.35, -r * 0.4, r * 0.25, r * 0.12);
      break;
    }
    case "gem": {
      ctx.beginPath(); ctx.moveTo(-r * 0.9, -r * 0.25); ctx.lineTo(-r * 0.5, -r * 0.75); ctx.lineTo(r * 0.5, -r * 0.75); ctx.lineTo(r * 0.9, -r * 0.25); ctx.lineTo(0, r * 0.95); ctx.closePath();
      fillStroke(ctx, lg(ctx, -r, r, "#a5f3fc", "#0e7490"), lw);
      ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = lw * 0.5;
      ctx.beginPath(); ctx.moveTo(-r * 0.9, -r * 0.25); ctx.lineTo(r * 0.9, -r * 0.25); ctx.moveTo(-r * 0.3, -r * 0.25); ctx.lineTo(0, r * 0.95); ctx.lineTo(r * 0.3, -r * 0.25); ctx.moveTo(-r * 0.3, -r * 0.25); ctx.lineTo(-r * 0.1, -r * 0.75); ctx.moveTo(r * 0.3, -r * 0.25); ctx.lineTo(r * 0.1, -r * 0.75); ctx.stroke();
      const tw = (Math.sin(t * 4) + 1) / 2;
      ctx.fillStyle = `rgba(255,255,255,${0.5 + tw * 0.5})`;
      ctx.beginPath(); const sx = -r * 0.45, sy = -r * 0.45, s = r * (0.15 + tw * 0.15);
      ctx.moveTo(sx, sy - s); ctx.lineTo(sx + s * 0.25, sy); ctx.lineTo(sx, sy + s); ctx.lineTo(sx - s * 0.25, sy); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(sx - s, sy); ctx.lineTo(sx, sy + s * 0.25); ctx.lineTo(sx + s, sy); ctx.lineTo(sx, sy - s * 0.25); ctx.closePath(); ctx.fill();
      break;
    }
    case "boot": {
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 0.95); ctx.lineTo(r * 0.1, -r * 0.95); ctx.lineTo(r * 0.12, -r * 0.05);
      ctx.quadraticCurveTo(r * 0.95, -r * 0.05, r * 0.95, r * 0.45); ctx.lineTo(r * 0.95, r * 0.6); ctx.lineTo(-r * 0.6, r * 0.6); ctx.closePath();
      fillStroke(ctx, lg(ctx, -r, r, "#a16207", "#57290b"), lw);
      ctx.beginPath(); rr(ctx, -r * 0.65, r * 0.5, r * 1.65, r * 0.3, r * 0.1); fillStroke(ctx, "#292524", lw * 0.8);
      ctx.strokeStyle = "#fde68a"; ctx.lineWidth = lw * 0.6;
      for (let i = 0; i < 3; i++) { const y = -r * 0.7 + i * r * 0.25; ctx.beginPath(); ctx.moveTo(-r * 0.2, y); ctx.lineTo(r * 0.1, y + r * 0.12); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(r * 0.55, r * 0.2, r * 0.12, 0, TAU); ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fill();
      shine(ctx, -r * 0.35, -r * 0.5, r * 0.08, r * 0.3, 0.35, 0);
      break;
    }
    case "spoon": {
      ctx.rotate(-0.6);
      ctx.beginPath(); rr(ctx, -r * 0.1, -r * 0.1, r * 1.1, r * 0.2, r * 0.1); fillStroke(ctx, "#cbd5e1", lw * 0.8);
      ctx.beginPath(); ctx.ellipse(-r * 0.45, 0, r * 0.5, r * 0.38, 0, 0, TAU); fillStroke(ctx, lg(ctx, -r * 0.4, r * 0.4, "#f8fafc", "#64748b"), lw);
      shine(ctx, -r * 0.55, -r * 0.12, r * 0.2, r * 0.08, 0.9, 0);
      break;
    }
    case "shell": {
      for (let i = 3; i >= 0; i--) {
        ctx.beginPath(); ctx.ellipse(-r * 0.55 + i * r * 0.38, 0, r * 0.42, r * (0.75 - i * 0.08), 0, -Math.PI / 2, Math.PI / 2);
        ctx.closePath(); fillStroke(ctx, lg(ctx, -r, r, "#fdba74", "#c2410c"), lw * 0.8);
      }
      ctx.beginPath(); ctx.moveTo(-r * 0.55, -r * 0.75); ctx.lineTo(-r * 0.95, -r * 0.2); ctx.lineTo(-r * 0.55, r * 0.75); ctx.closePath(); fillStroke(ctx, "#ea580c", lw * 0.8);
      break;
    }
    case "bottle": {
      ctx.rotate(0.4);
      ctx.beginPath(); rr(ctx, -r * 0.12, -r * 1.05, r * 0.24, r * 0.22, r * 0.05); fillStroke(ctx, "#a16207", lw * 0.7);
      ctx.beginPath(); ctx.moveTo(-r * 0.14, -r * 0.85); ctx.lineTo(r * 0.14, -r * 0.85); ctx.lineTo(r * 0.16, -r * 0.45);
      ctx.quadraticCurveTo(r * 0.5, -r * 0.35, r * 0.5, -r * 0.05); ctx.lineTo(r * 0.5, r * 0.85); ctx.quadraticCurveTo(0, r * 1.0, -r * 0.5, r * 0.85); ctx.lineTo(-r * 0.5, -r * 0.05);
      ctx.quadraticCurveTo(-r * 0.5, -r * 0.35, -r * 0.16, -r * 0.45); ctx.closePath();
      ctx.globalAlpha = 0.8; fillStroke(ctx, lg(ctx, -r, r, "#86efac", "#15803d"), lw); ctx.globalAlpha = 1;
      ctx.beginPath(); rr(ctx, -r * 0.25, -r * 0.1, r * 0.4, r * 0.7, r * 0.08); ctx.fillStyle = "#fef3c7"; ctx.fill();
      ctx.strokeStyle = "rgba(120,53,15,0.5)"; ctx.lineWidth = lw * 0.4;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-r * 0.18, r * (0.05 + i * 0.17)); ctx.lineTo(r * 0.08, r * (0.05 + i * 0.17)); ctx.stroke(); }
      shine(ctx, -r * 0.35, r * 0.1, r * 0.06, r * 0.4, 0.6, 0);
      break;
    }
    case "plank": {
      ctx.rotate(-0.25);
      ctx.beginPath(); rr(ctx, -r, -r * 0.32, r * 2, r * 0.64, r * 0.12); fillStroke(ctx, lg(ctx, -r * 0.3, r * 0.3, "#d6a46a", "#8a5a2b"), lw);
      ctx.strokeStyle = "rgba(90,50,20,0.55)"; ctx.lineWidth = lw * 0.5;
      ctx.beginPath(); ctx.moveTo(-r * 0.9, -r * 0.1); ctx.bezierCurveTo(-r * 0.3, -r * 0.2, r * 0.2, 0, r * 0.9, -r * 0.12); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(r * 0.3, r * 0.1, r * 0.14, r * 0.08, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = "#475569";
      for (const x of [-0.75, 0.75]) { ctx.beginPath(); ctx.arc(x * r, 0, r * 0.07, 0, TAU); ctx.fill(); }
      ctx.beginPath(); ctx.moveTo(r, -r * 0.32); ctx.lineTo(r * 0.82, -r * 0.05); ctx.lineTo(r, r * 0.1); ctx.fillStyle = "#8a5a2b"; ctx.fill();
      break;
    }
    case "brick": {
      ctx.rotate(0.15);
      ctx.beginPath(); rr(ctx, -r * 0.95, -r * 0.55, r * 1.9, r * 1.1, r * 0.12); fillStroke(ctx, "#f8fafc", lw);
      ctx.save(); ctx.clip();
      ctx.fillStyle = "#dc2626"; ctx.fillRect(-r * 0.95, -r * 0.55, r * 1.9, r * 0.45);
      ctx.restore();
      ctx.strokeStyle = "rgba(59,13,46,0.4)"; ctx.lineWidth = lw * 0.5;
      ctx.beginPath(); ctx.moveTo(-r * 0.95, -r * 0.1); ctx.lineTo(r * 0.95, -r * 0.1); ctx.moveTo(0, -r * 0.55); ctx.lineTo(0, -r * 0.1); ctx.moveTo(-r * 0.45, -r * 0.1); ctx.lineTo(-r * 0.45, r * 0.55); ctx.moveTo(r * 0.45, -r * 0.1); ctx.lineTo(r * 0.45, r * 0.55); ctx.stroke();
      shine(ctx, -r * 0.6, -r * 0.38, r * 0.2, r * 0.06, 0.5, 0);
      break;
    }
    case "anchor": {
      ctx.lineCap = "round";
      const p = () => { ctx.beginPath(); ctx.moveTo(0, -r * 0.6); ctx.lineTo(0, r * 0.8); ctx.moveTo(-r * 0.4, -r * 0.3); ctx.lineTo(r * 0.4, -r * 0.3); ctx.moveTo(-r * 0.8, r * 0.25); ctx.quadraticCurveTo(-r * 0.6, r * 0.85, 0, r * 0.85); ctx.quadraticCurveTo(r * 0.6, r * 0.85, r * 0.8, r * 0.25); };
      p(); ctx.strokeStyle = INK; ctx.lineWidth = r * 0.32; ctx.stroke();
      p(); ctx.strokeStyle = "#64748b"; ctx.lineWidth = r * 0.18; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -r * 0.78, r * 0.18, 0, TAU); ctx.lineWidth = r * 0.12; ctx.strokeStyle = INK; ctx.stroke();
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * r * 0.8, r * 0.25); ctx.lineTo(s * r * 0.95, r * 0.5); ctx.lineTo(s * r * 0.62, r * 0.4); ctx.closePath(); fillStroke(ctx, "#64748b", lw * 0.6); }
      ctx.fillStyle = "rgba(194,65,12,0.6)"; ctx.beginPath(); ctx.arc(0, r * 0.3, r * 0.08, 0, TAU); ctx.fill();
      break;
    }
    default:
      drawSnack(ctx, id, r, t);
  }
  ctx.restore();
}

// ------------------------------------------------------------- snacks
const THING_ALIAS = { boot: "boot", spoon: "spoon", bottle: "bottle", glowshroom: "shroom" };
export function drawSnack(ctx, id, r, t = 0) {
  const lw = Math.max(1, r * 0.09);
  if (THING_ALIAS[id]) { drawThing(ctx, THING_ALIAS[id], r, t); return; }
  ctx.save();
  switch (id) {
    case "berries":
      ctx.save(); ctx.translate(-r * 0.35, r * 0.2); drawThing(ctx, "berry", r * 0.6, t); ctx.restore();
      ctx.save(); ctx.translate(r * 0.35, r * 0.25); drawThing(ctx, "berry", r * 0.55, t); ctx.restore();
      ctx.save(); ctx.translate(0, -r * 0.3); drawThing(ctx, "berry", r * 0.55, t); ctx.restore();
      break;
    case "dragonfly": {
      const flap = Math.sin(t * 30) * 0.25;
      ctx.fillStyle = "rgba(186,230,253,0.7)"; ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.6;
      for (const s of [-1, 1]) for (const k of [0, 1]) {
        ctx.beginPath(); ctx.ellipse(-r * 0.1 + k * r * 0.35, s * r * 0.35, r * 0.45, r * 0.16, s * (0.3 + flap) + k * 0.2 * s, 0, TAU); ctx.fill(); ctx.stroke();
      }
      ctx.beginPath(); rr(ctx, -r, -r * 0.1, r * 1.3, r * 0.2, r * 0.1); fillStroke(ctx, "#14b8a6", lw);
      ball(ctx, r * 0.45, 0, r * 0.22, "#5eead4", "#0f766e", lw);
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(r * 0.55, -r * 0.08, r * 0.07, 0, TAU); ctx.fill();
      break;
    }
    case "honeycomb": {
      const hex = (x, y, s) => { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); } ctx.closePath(); fillStroke(ctx, lg(ctx, y - s, y + s, "#fde047", "#d97706"), lw); ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.arc(x - s * 0.3, y - s * 0.3, s * 0.2, 0, TAU); ctx.fill(); };
      const s = r * 0.42;
      [[0, 0], [1.5, -0.87], [1.5, 0.87], [-1.5, -0.87], [-1.5, 0.87], [0, -1.73], [0, 1.73]].forEach(([x, y]) => hex(x * s, y * s, s * 0.95));
      ctx.save(); ctx.translate(r * 0.7, -r * 0.7);
      ctx.beginPath(); ctx.ellipse(0, 0, r * 0.22, r * 0.15, 0, 0, TAU); fillStroke(ctx, "#facc15", lw * 0.8);
      ctx.fillStyle = INK; ctx.fillRect(-r * 0.05, -r * 0.14, r * 0.07, r * 0.28);
      ctx.restore();
      break;
    }
    case "burr": {
      ctx.strokeStyle = "#65a30d"; ctx.lineWidth = lw * 0.8;
      for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5 + r * 0.1); ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.9 + r * 0.1); ctx.stroke(); }
      ball(ctx, 0, r * 0.1, r * 0.55, "#bef264", "#3f6212", lw);
      ctx.fillStyle = "#c026d3";
      for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse((i - 3) * r * 0.1, -r * 0.55, r * 0.06, r * 0.28, (i - 3) * 0.2, 0, TAU); ctx.fill(); }
      break;
    }
    case "purse": {
      ctx.save(); ctx.translate(r * 0.15, -r * 0.6); drawThing(ctx, "coin", r * 0.25, t); ctx.restore();
      ctx.save(); ctx.translate(-r * 0.2, -r * 0.55); drawThing(ctx, "coin", r * 0.22, t + 1); ctx.restore();
      ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.45); ctx.quadraticCurveTo(-r * 1.0, r * 0.1, -r * 0.7, r * 0.8); ctx.lineTo(r * 0.7, r * 0.8); ctx.quadraticCurveTo(r * 1.0, r * 0.1, r * 0.4, -r * 0.45); ctx.closePath();
      fillStroke(ctx, lg(ctx, -r, r, "#c084fc", "#6b21a8"), lw);
      ctx.beginPath(); rr(ctx, -r * 0.5, -r * 0.5, r, r * 0.2, r * 0.1); fillStroke(ctx, "#fbbf24", lw * 0.8);
      ctx.beginPath(); ctx.arc(0, r * 0.25, r * 0.15, 0, TAU); fillStroke(ctx, "#fde047", lw * 0.6);
      shine(ctx, -r * 0.45, 0, r * 0.08, r * 0.25, 0.4, 0.2);
      break;
    }
    case "minnow":
      for (const [x, y, s] of [[-0.35, -0.35, 0.5], [0.35, 0.05, 0.55], [-0.3, 0.45, 0.45]]) {
        ctx.save(); ctx.translate(x * r, y * r + Math.sin(t * 4 + x * 5) * r * 0.05); ctx.scale(-1, 1); drawThing(ctx, "fishbit", s * r, t); ctx.restore();
        ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x * r + s * r * 0.45, y * r - s * r * 0.1, s * r * 0.1, 0, TAU); ctx.fill();
      }
      break;
    case "crawdad": {
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.ellipse(r * 0.65, s * r * 0.45, r * 0.3, r * 0.18, s * 0.4, 0, TAU); fillStroke(ctx, "#ef4444", lw);
        ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(r * 0.75, s * r * 0.45); ctx.lineTo(r * 0.98, s * r * 0.4); ctx.stroke();
      }
      ctx.save(); ctx.scale(0.9, 0.8); drawThing(ctx, "shell", r * 0.9, t); ctx.restore();
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(r * 0.3, -r * 0.15, r * 0.07, 0, TAU); ctx.arc(r * 0.3, r * 0.15, r * 0.07, 0, TAU); ctx.fill();
      break;
    }
    case "lure": {
      ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = lw * 0.6;
      ctx.beginPath(); ctx.moveTo(r * 0.5, 0); ctx.lineTo(r, -r * 0.9); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 0, r * 0.65, r * 0.35, 0, 0, TAU);
      const g = ctx.createLinearGradient(-r, 0, r, 0); g.addColorStop(0, "#f43f5e"); g.addColorStop(0.5, "#facc15"); g.addColorStop(1, "#22c55e");
      fillStroke(ctx, g, lw);
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(r * 0.35, -r * 0.05, r * 0.08, 0, TAU); ctx.fill();
      for (const x of [-0.6, 0]) { ctx.save(); ctx.translate(x * r, r * 0.55); drawThing(ctx, "hook", r * 0.3, t); ctx.restore(); }
      shine(ctx, -r * 0.1, -r * 0.15, r * 0.25, r * 0.07, 0.7, 0);
      break;
    }
    case "jellyfish":
      ctx.strokeStyle = "rgba(236,72,153,0.7)"; ctx.lineWidth = lw; ctx.lineCap = "round";
      for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(i * r * 0.14, 0); ctx.bezierCurveTo(i * r * 0.2 + Math.sin(t * 3 + i) * r * 0.3, r * 0.4, i * r * 0.1, r * 0.6, i * r * 0.2 + Math.sin(t * 3 + i + 1) * r * 0.2, r); ctx.stroke(); }
      ctx.save(); ctx.translate(0, -r * 0.2); drawThing(ctx, "jelly", r * 0.75, t); ctx.restore();
      break;
    case "kelpbed":
      for (const x of [-0.5, 0, 0.5]) { ctx.save(); ctx.translate(x * r, 0); drawThing(ctx, "kelp", r * 0.85, t + x * 2); ctx.restore(); }
      ctx.beginPath(); ctx.ellipse(0, r * 0.9, r * 0.9, r * 0.18, 0, 0, TAU); fillStroke(ctx, "#a8a29e", lw);
      break;
    case "chest": {
      ctx.save(); ctx.translate(-r * 0.25, -r * 0.45); drawThing(ctx, "gem", r * 0.28, t); ctx.restore();
      ctx.save(); ctx.translate(r * 0.3, -r * 0.4); drawThing(ctx, "coin", r * 0.24, t); ctx.restore();
      ctx.beginPath(); ctx.moveTo(-r * 0.9, -r * 0.3); ctx.quadraticCurveTo(0, -r * 0.6, r * 0.9, -r * 0.3); ctx.lineTo(r * 0.9, 0); ctx.lineTo(-r * 0.9, 0); ctx.closePath(); fillStroke(ctx, "#b45309", lw);
      ctx.beginPath(); rr(ctx, -r * 0.9, -r * 0.05, r * 1.8, r * 0.85, r * 0.1); fillStroke(ctx, lg(ctx, 0, r, "#d97706", "#78350f"), lw);
      ctx.fillStyle = "#fbbf24";
      ctx.fillRect(-r * 0.6, -r * 0.05, r * 0.15, r * 0.85); ctx.fillRect(r * 0.45, -r * 0.05, r * 0.15, r * 0.85);
      ctx.beginPath(); rr(ctx, -r * 0.14, r * 0.05, r * 0.28, r * 0.3, r * 0.05); fillStroke(ctx, "#fde047", lw * 0.6);
      break;
    }
    case "urchin": drawThing(ctx, "urchin", r, t); break;
    case "boat": {
      ctx.strokeStyle = INK; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(0, r * 0.2); ctx.lineTo(0, -r * 0.95); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r * 0.06, -r * 0.9); ctx.lineTo(r * 0.75, r * 0.05); ctx.lineTo(r * 0.06, r * 0.05); ctx.closePath(); fillStroke(ctx, "#f8fafc", lw);
      ctx.beginPath(); ctx.moveTo(-r * 0.06, -r * 0.7); ctx.lineTo(-r * 0.55, r * 0.05); ctx.lineTo(-r * 0.06, r * 0.05); ctx.closePath(); fillStroke(ctx, "#fecaca", lw);
      ctx.beginPath(); ctx.moveTo(-r, r * 0.15); ctx.lineTo(r, r * 0.15); ctx.lineTo(r * 0.7, r * 0.65); ctx.lineTo(-r * 0.75, r * 0.65); ctx.closePath(); fillStroke(ctx, lg(ctx, 0, r * 0.7, "#ef4444", "#7f1d1d"), lw);
      ctx.fillStyle = "#fff"; ctx.fillRect(-r * 0.85, r * 0.25, r * 1.7, r * 0.06);
      for (const x of [-0.4, 0, 0.4]) { ctx.beginPath(); ctx.arc(x * r, r * 0.45, r * 0.07, 0, TAU); ctx.fillStyle = "#fde68a"; ctx.fill(); }
      break;
    }
    case "lighthouse": {
      ctx.save(); const glow = ctx.createRadialGradient(0, -r * 0.75, 0, 0, -r * 0.75, r * 0.8);
      glow.addColorStop(0, "rgba(254,240,138,0.9)"); glow.addColorStop(1, "rgba(254,240,138,0)");
      ctx.fillStyle = glow; ctx.beginPath(); ctx.moveTo(0, -r * 0.75); ctx.arc(0, -r * 0.75, r * 0.9, Math.sin(t) * 0.6 - 0.3, Math.sin(t) * 0.6 + 0.3); ctx.fill(); ctx.restore();
      ctx.beginPath(); ctx.moveTo(-r * 0.4, r * 0.9); ctx.lineTo(-r * 0.22, -r * 0.55); ctx.lineTo(r * 0.22, -r * 0.55); ctx.lineTo(r * 0.4, r * 0.9); ctx.closePath();
      ctx.save(); ctx.clip();
      for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? "#f8fafc" : "#dc2626"; ctx.fillRect(-r, -r * 0.55 + i * r * 0.3, r * 2, r * 0.3); }
      ctx.restore();
      ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
      ctx.beginPath(); rr(ctx, -r * 0.2, -r * 0.85, r * 0.4, r * 0.3, r * 0.05); fillStroke(ctx, "#fef08a", lw);
      ctx.beginPath(); ctx.moveTo(-r * 0.28, -r * 0.85); ctx.lineTo(0, -r * 1.05); ctx.lineTo(r * 0.28, -r * 0.85); ctx.closePath(); fillStroke(ctx, "#1e293b", lw);
      ctx.beginPath(); rr(ctx, -r * 0.08, r * 0.55, r * 0.16, r * 0.35, r * 0.06); fillStroke(ctx, "#78350f", lw * 0.6);
      break;
    }
    case "palm": {
      ctx.beginPath(); ctx.ellipse(0, r * 0.75, r * 0.95, r * 0.3, 0, Math.PI, 0); ctx.closePath(); fillStroke(ctx, lg(ctx, r * 0.4, r * 0.8, "#fde68a", "#d97706"), lw);
      ctx.strokeStyle = INK; ctx.lineWidth = r * 0.17; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-r * 0.1, r * 0.55); ctx.quadraticCurveTo(-r * 0.2, -r * 0.1, r * 0.1, -r * 0.5); ctx.stroke();
      ctx.strokeStyle = "#a16207"; ctx.lineWidth = r * 0.1;
      ctx.beginPath(); ctx.moveTo(-r * 0.1, r * 0.55); ctx.quadraticCurveTo(-r * 0.2, -r * 0.1, r * 0.1, -r * 0.5); ctx.stroke();
      for (const a of [-2.6, -1.9, -1.2, -0.5, 0.2]) {
        ctx.save(); ctx.translate(r * 0.1, -r * 0.5); ctx.rotate(a + Math.sin(t * 2 + a) * 0.06);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(r * 0.35, -r * 0.25, r * 0.75, r * 0.1); ctx.quadraticCurveTo(r * 0.35, -r * 0.05, 0, 0);
        fillStroke(ctx, "#22c55e", lw * 0.7); ctx.restore();
      }
      for (const [x, y] of [[0.02, -0.42], [0.2, -0.4]]) ball(ctx, x * r, y * r, r * 0.1, "#a16207", "#422006", lw * 0.5);
      break;
    }
    case "kraken": {
      ctx.lineCap = "round";
      const path = () => { ctx.beginPath(); ctx.moveTo(-r * 0.7, r * 0.9); ctx.bezierCurveTo(-r * 0.9, -r * 0.2, r * 0.3 + Math.sin(t * 2) * r * 0.1, -r * 0.2, r * 0.5, -r * 0.65); ctx.quadraticCurveTo(r * 0.65, -r * 0.95, r * 0.35, -r * 0.9); };
      path(); ctx.strokeStyle = INK; ctx.lineWidth = r * 0.5; ctx.stroke();
      path(); ctx.strokeStyle = "#a855f7"; ctx.lineWidth = r * 0.36; ctx.stroke();
      ctx.fillStyle = "#f5d0fe";
      for (const [x, y, s] of [[-0.62, 0.55, 0.1], [-0.52, 0.15, 0.09], [-0.25, -0.15, 0.08], [0.1, -0.3, 0.07], [0.4, -0.55, 0.06]]) {
        ctx.beginPath(); ctx.arc(x * r + r * 0.12, y * r + r * 0.05, s * r, 0, TAU); ctx.fill();
      }
      break;
    }
    case "galleon": {
      ctx.strokeStyle = INK; ctx.lineWidth = lw;
      for (const x of [-0.45, 0.05, 0.5]) { ctx.beginPath(); ctx.moveTo(x * r, r * 0.2); ctx.lineTo(x * r + r * 0.05, -r * 0.85); ctx.stroke(); }
      for (const [x, s] of [[-0.45, 0.7], [0.05, 0.9], [0.5, 0.6]]) {
        ctx.beginPath(); rr(ctx, x * r - r * 0.18 * s * 1.4, -r * 0.7 * s, r * 0.36 * s * 1.4, r * 0.55 * s, r * 0.05);
        fillStroke(ctx, "#e7e5e4", lw * 0.7);
        ctx.fillStyle = "rgba(59,13,46,0.3)"; ctx.beginPath(); ctx.arc(x * r + r * 0.06, -r * 0.5 * s, r * 0.07, 0, TAU); ctx.fill();
      }
      ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r * 0.95, r * 0.15); ctx.lineTo(r * 0.7, r * 0.7); ctx.lineTo(-r * 0.75, r * 0.65); ctx.closePath(); fillStroke(ctx, lg(ctx, 0, r * 0.7, "#92400e", "#451a03"), lw);
      ctx.fillStyle = "#fbbf24"; ctx.fillRect(-r * 0.8, r * 0.2, r * 1.6, r * 0.05);
      ctx.fillStyle = "#1c1917"; for (const x of [-0.5, -0.15, 0.2, 0.5]) { ctx.beginPath(); ctx.arc(x * r, r * 0.4, r * 0.06, 0, TAU); ctx.fill(); }
      break;
    }
    default:
      ball(ctx, 0, 0, r * 0.8, "#f5d0fe", "#a21caf", lw);
  }
  ctx.restore();
}

// ------------------------------------------------------------ monsters
// m: { kind, r, t, dir (angle), stun, charge (0..1 telegraph), small, hurt }
export function drawMonster(ctx, m, t) {
  const r = m.r, lw = Math.max(1.2, r * 0.12);
  ctx.save();
  ctx.translate(m.x, m.y);
  const stunned = m.stun > 0;
  if (m.kind === "worm") {
    const segs = 5, a = m.dir;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let i = segs - 1; i >= 0; i--) {
      const back = i * r * 0.6;
      const wig = Math.sin(t * 8 - i * 1.1) * r * 0.25 * (stunned ? 0.2 : 1);
      const x = -ca * back - sa * wig, y = -sa * back + ca * wig;
      const s = r * (i === 0 ? 0.75 : 0.62 - i * 0.05);
      ball(ctx, x, y, s, i % 2 ? "#bef264" : "#d9f99d", "#4d7c0f", lw);
    }
    ctx.rotate(Math.cos(a) < 0 ? 0 : 0);
    face(ctx, ca * r * 0.1, sa * r * 0.1 - r * 0.15, r * 0.75, ca, stunned, "worm", t, m);
  } else if (m.kind === "bug") {
    const shake = m.charge > 0 ? Math.sin(t * 60) * r * 0.08 * m.charge : 0;
    ctx.translate(shake, 0);
    ctx.strokeStyle = INK; ctx.lineWidth = lw * 0.8; ctx.lineCap = "round";
    for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) {
      const k = Math.sin(t * 14 + i * 2 + (s > 0 ? 1 : 0)) * 0.3;
      ctx.beginPath(); ctx.moveTo(i * r * 0.4, r * 0.3); ctx.lineTo(i * r * 0.4 + s * r * 0.35, r * 0.9 + k * r * 0.2); ctx.stroke();
    }
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * 0.8, 0, 0, TAU);
    fillStroke(ctx, lg(ctx, -r, r, m.charge > 0.5 ? "#fde047" : "#facc15", m.charge > 0.5 ? "#b91c1c" : "#a16207"), lw);
    ctx.strokeStyle = "rgba(59,13,46,0.5)"; ctx.lineWidth = lw * 0.7;
    ctx.beginPath(); ctx.moveTo(0, -r * 0.8); ctx.lineTo(0, r * 0.75); ctx.stroke();
    ctx.fillStyle = "rgba(59,13,46,0.45)";
    for (const [x, y] of [[-0.5, -0.2], [0.5, -0.2], [-0.35, 0.35], [0.4, 0.35]]) { ctx.beginPath(); ctx.arc(x * r, y * r, r * 0.12, 0, TAU); ctx.fill(); }
    shine(ctx, -r * 0.45, -r * 0.45, r * 0.3, r * 0.12, 0.6, -0.3);
    face(ctx, Math.cos(m.dir) * r * 0.25, -r * 0.2, r * 0.8, Math.cos(m.dir), stunned, "bug", t, m);
  } else {
    // splotch: amoeba
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * TAU;
      const d = r * (0.95 + 0.1 * Math.sin(a * 3 + t * 3 + m.seed) + 0.07 * Math.sin(a * 5 - t * 4));
      ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d * 0.9);
    }
    ctx.closePath();
    ctx.globalAlpha = 0.92;
    fillStroke(ctx, lg(ctx, -r, r, "#fdba74", "#ea580c"), lw);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(124,45,18,0.35)";
    ctx.beginPath(); ctx.arc(r * 0.25, r * 0.3, r * 0.22, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(-r * 0.35, r * 0.4, r * 0.12, 0, TAU); ctx.fill();
    shine(ctx, -r * 0.4, -r * 0.45, r * 0.28, r * 0.13);
    face(ctx, 0, -r * 0.1, r * 0.85, Math.cos(m.dir), stunned, "splotch", t, m);
  }
  if (stunned) {
    for (let i = 0; i < 3; i++) {
      const a = t * 4 + (i / 3) * TAU;
      ctx.save(); ctx.translate(Math.cos(a) * r * 0.9, -r * 1.05 + Math.sin(a) * r * 0.25);
      star(ctx, r * 0.22, "#fde047");
      ctx.restore();
    }
  }
  ctx.restore();
}
function star(ctx, s, c) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - Math.PI / 2; const d = i % 2 ? s * 0.45 : s; ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
  ctx.closePath(); ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = s * 0.2; ctx.strokeStyle = INK; ctx.stroke();
}
function face(ctx, x, y, s, look, stunned, kind, t, m) {
  ctx.save(); ctx.translate(x, y);
  const gap = s * 0.32, er = s * 0.24;
  if (stunned) {
    ctx.strokeStyle = INK; ctx.lineWidth = s * 0.08; ctx.lineCap = "round";
    for (const dx of [-gap, gap]) {
      ctx.beginPath();
      for (let i = 0; i < 12; i++) { const a = i * 0.9 + t * 6; const d = (i / 12) * er; ctx.lineTo(dx + Math.cos(a) * d, Math.sin(a) * d); }
      ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(-s * 0.2, s * 0.4); ctx.quadraticCurveTo(0, s * 0.3, s * 0.2, s * 0.45); ctx.stroke();
  } else {
    const angry = kind === "bug" ? m.charge > 0 : true;
    for (const dx of [-gap, gap]) {
      ctx.beginPath(); ctx.arc(dx, 0, er, 0, TAU); ctx.fillStyle = kind === "bug" && m.charge > 0.5 ? "#fecaca" : "#fff"; ctx.fill();
      ctx.lineWidth = s * 0.06; ctx.strokeStyle = INK; ctx.stroke();
      ctx.beginPath(); ctx.arc(dx + look * er * 0.4, er * 0.15, er * 0.5, 0, TAU); ctx.fillStyle = kind === "bug" && m.charge > 0.5 ? "#dc2626" : INK; ctx.fill();
    }
    if (angry) {
      ctx.strokeStyle = INK; ctx.lineWidth = s * 0.09; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-gap - er, -er * 1.3); ctx.lineTo(-gap + er * 0.8, -er * 0.7);
      ctx.moveTo(gap + er, -er * 1.3); ctx.lineTo(gap - er * 0.8, -er * 0.7); ctx.stroke();
    }
    // mouth with fangs
    ctx.beginPath(); ctx.moveTo(-s * 0.28, s * 0.42); ctx.quadraticCurveTo(0, s * (0.62 + (m.chew || 0) * 0.2), s * 0.28, s * 0.42); ctx.closePath();
    ctx.fillStyle = "#7f1d1d"; ctx.fill(); ctx.lineWidth = s * 0.06; ctx.strokeStyle = INK; ctx.stroke();
    ctx.fillStyle = "#fff";
    for (const dx of [-0.13, 0.13]) { ctx.beginPath(); ctx.moveTo(s * (dx - 0.06), s * 0.43); ctx.lineTo(s * dx, s * 0.55); ctx.lineTo(s * (dx + 0.06), s * 0.43); ctx.fill(); }
  }
  ctx.restore();
}

// ------------------------------------------------------- the player blob
export const BLOB_N = 18;
const BCOS = Array.from({ length: BLOB_N }, (_, i) => Math.cos((i / BLOB_N) * TAU));
const BSIN = Array.from({ length: BLOB_N }, (_, i) => Math.sin((i / BLOB_N) * TAU));
export function makeJelly() { return { o: new Float32Array(BLOB_N), w: new Float32Array(BLOB_N), pvx: 0, pvy: 0 }; }
export function jiggle(j, vx, vy, r, dt) {
  const inv = 1 / Math.max(dt, 1e-3);
  let ax = (vx - j.pvx) * inv, ay = (vy - j.pvy) * inv;
  const am = Math.hypot(ax, ay);
  if (am > 3000) { ax *= 3000 / am; ay *= 3000 / am; }
  j.pvx = vx; j.pvy = vy;
  const inert = 0.25 / Math.max(5, r);
  const N = BLOB_N;
  for (let i = 0; i < N; i++) {
    const f = -180 * j.o[i] - 7 * j.w[i] + 100 * (j.o[(i + N - 1) % N] + j.o[(i + 1) % N] - 2 * j.o[i]) - (ax * BCOS[i] + ay * BSIN[i]) * inert;
    j.w[i] += f * dt;
  }
  for (let i = 0; i < N; i++) j.o[i] = clamp(j.o[i] + j.w[i] * dt, -0.35, 0.45);
}
export function pokeJelly(j, amt, dir = null) {
  for (let i = 0; i < BLOB_N; i++) {
    const a = (i / BLOB_N) * TAU;
    j.w[i] += dir === null ? amt * (0.6 + 0.4 * Math.cos(2 * a + amt)) : amt * Math.max(0, Math.cos(a - dir)) ** 2;
  }
}
// p: { x, y, r, vx, vy, jelly, face:{lookX, lookY, blink, mood} }
export function drawBlob(ctx, p, t, S) {
  const r = p.r * S, j = p.jelly;
  const sp = Math.hypot(p.vx, p.vy);
  const stretch = Math.min(0.14, sp / 2200);
  const va = Math.atan2(p.vy, p.vx);
  ctx.save(); ctx.translate(p.x * S, p.y * S);
  ctx.beginPath();
  const px = [], py = [];
  for (let i = 0; i < BLOB_N; i++) {
    const a = (i / BLOB_N) * TAU;
    const k = 1 + j.o[i] + 0.035 * Math.sin(a * 3 + t * 2.6) + stretch * Math.cos(2 * (a - va));
    px.push(Math.cos(a) * r * k); py.push(Math.sin(a) * r * k);
  }
  for (let i = 0; i < BLOB_N; i++) {
    const n = (i + 1) % BLOB_N;
    const mx = (px[i] + px[n]) / 2, my = (py[i] + py[n]) / 2;
    if (i === 0) ctx.moveTo(mx, my); else ctx.quadraticCurveTo(px[i], py[i], mx, my);
  }
  ctx.quadraticCurveTo(px[0], py[0], (px[0] + px[1]) / 2, (py[0] + py[1]) / 2);
  ctx.closePath();
  const hurt = p.hurt > 0;
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.15);
  g.addColorStop(0, hurt ? "#fecdd3" : "#d6fff6"); g.addColorStop(0.55, hurt ? "#fb7185" : "#5eead4"); g.addColorStop(1, hurt ? "#be123c" : "#0d9488");
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.12); ctx.strokeStyle = INK; ctx.stroke();
  shine(ctx, -r * 0.4, -r * 0.45, r * 0.32, r * 0.16, 0.85, -0.6);
  ctx.beginPath(); ctx.arc(r * 0.45, -r * 0.55, r * 0.07, 0, TAU); ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.fill();
  // face
  const lx = p.face.lookX, ly = p.face.lookY;
  const fx = lx * r * 0.22, fy = ly * r * 0.18 - r * 0.05;
  const er = r * 0.24, gap = r * 0.3;
  const blink = p.face.blink > 0;
  for (const dx of [-gap, gap]) {
    if (blink || p.hurt > 0) {
      ctx.strokeStyle = INK; ctx.lineWidth = r * 0.09; ctx.lineCap = "round";
      ctx.beginPath();
      if (p.hurt > 0) { ctx.moveTo(fx + dx - er * 0.6, fy - er * 0.6); ctx.lineTo(fx + dx + er * 0.6, fy + er * 0.6); ctx.moveTo(fx + dx + er * 0.6, fy - er * 0.6); ctx.lineTo(fx + dx - er * 0.6, fy + er * 0.6); }
      else { ctx.moveTo(fx + dx - er * 0.7, fy); ctx.quadraticCurveTo(fx + dx, fy + er * 0.5, fx + dx + er * 0.7, fy); }
      ctx.stroke();
    } else {
      ctx.beginPath(); ctx.ellipse(fx + dx, fy, er * 0.9, er * 1.1, 0, 0, TAU); ctx.fillStyle = "#fff"; ctx.fill();
      ctx.lineWidth = r * 0.06; ctx.strokeStyle = INK; ctx.stroke();
      ctx.beginPath(); ctx.arc(fx + dx + lx * er * 0.35, fy + ly * er * 0.35 + er * 0.1, er * 0.58, 0, TAU); ctx.fillStyle = INK; ctx.fill();
      ctx.beginPath(); ctx.arc(fx + dx + lx * er * 0.35 - er * 0.22, fy + ly * er * 0.35 - er * 0.15, er * 0.2, 0, TAU); ctx.fillStyle = "#fff"; ctx.fill();
    }
  }
  ctx.fillStyle = "rgba(244,114,182,0.45)";
  for (const dx of [-gap * 1.55, gap * 1.55]) { ctx.beginPath(); ctx.ellipse(fx + dx, fy + er * 1.2, er * 0.5, er * 0.3, 0, 0, TAU); ctx.fill(); }
  ctx.strokeStyle = INK; ctx.lineWidth = r * 0.08; ctx.lineCap = "round";
  const my = fy + er * 1.35;
  if (p.face.mood === "strain") { ctx.beginPath(); ctx.ellipse(fx, my + er * 0.1, er * 0.35, er * 0.3, 0, 0, TAU); ctx.fillStyle = "#7f1d1d"; ctx.fill(); ctx.stroke(); }
  else if (p.face.mood === "ouch") { ctx.beginPath(); ctx.moveTo(fx - er * 0.6, my + er * 0.2); ctx.lineTo(fx - er * 0.2, my); ctx.lineTo(fx + er * 0.2, my + er * 0.2); ctx.lineTo(fx + er * 0.6, my); ctx.stroke(); }
  else if (p.face.mood === "yum") { ctx.beginPath(); ctx.arc(fx, my - er * 0.1, er * 0.55, 0.15, Math.PI - 0.15); ctx.closePath(); ctx.fillStyle = "#7f1d1d"; ctx.fill(); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(fx, my - er * 0.3, er * 0.45, 0.4, Math.PI - 0.4); ctx.stroke(); }
  ctx.restore();
}

// ------------------------------------------------------------ creature
// st: { t, mouth 0..1, mood: happy|grimace|sad|neutral|burp|hurt, wiggle 0..1, sick 0..1, blink }
const CREATURE_COL = [
  ["#fbcfe8", "#db2777"], // pondling pink
  ["#ddd6fe", "#7c3aed"], // riverfin lavender
  ["#c7d2fe", "#4f46e5"], // seacoil indigo
  ["#a5f3fc", "#0e7490"], // isleback teal
];
export function drawCreature(ctx, stage, s, st) {
  const t = st.t;
  const [light, dark] = CREATURE_COL[stage] || CREATURE_COL[0];
  const lw = Math.max(1.5, s * 0.05);
  const wig = st.wiggle || 0;
  ctx.save();
  ctx.rotate(Math.sin(t * 14) * 0.08 * wig);
  ctx.translate(0, Math.sin(t * 2) * s * 0.03 - Math.abs(Math.sin(t * 12)) * s * 0.06 * wig);
  const body = (fill) => { ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.lineJoin = "round"; ctx.stroke(); };
  const grad = (y0, y1) => { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, light); g.addColorStop(1, dark); return g; };
  let headX = 0, headY = 0, hs = s;
  if (stage === 0) {
    ctx.beginPath(); ctx.moveTo(-s * 0.6, 0);
    for (let i = 0; i <= 10; i++) { const x = -s * 0.6 - i * s * 0.1; const y = Math.sin(t * 6 - i * 0.6) * s * 0.06 * (i / 10 + 0.3); ctx.lineTo(x, y - s * 0.15 * (1 - i / 10)); }
    for (let i = 10; i >= 0; i--) { const x = -s * 0.6 - i * s * 0.1; const y = Math.sin(t * 6 - i * 0.6) * s * 0.06 * (i / 10 + 0.3); ctx.lineTo(x, y + s * 0.15 * (1 - i / 10)); }
    ctx.closePath(); body(grad(-s * 0.2, s * 0.2));
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.72, s * 0.6, 0, 0, TAU); body(grad(-s * 0.6, s * 0.6));
    headX = s * 0.15; headY = -s * 0.1; hs = s * 0.8;
  } else if (stage === 1) {
    ctx.beginPath(); ctx.moveTo(-s * 0.7, 0); ctx.lineTo(-s * 1.15, -s * 0.45 + Math.sin(t * 5) * s * 0.05); ctx.quadraticCurveTo(-s * 1.0, 0, -s * 1.15, s * 0.45 + Math.sin(t * 5) * s * 0.05); ctx.closePath(); body(dark);
    ctx.beginPath(); ctx.moveTo(-s * 0.3, -s * 0.4); ctx.quadraticCurveTo(-s * 0.05, -s * 0.95, s * 0.25, -s * 0.42); ctx.closePath(); body(dark);
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.85, s * 0.5, 0, 0, TAU); body(grad(-s * 0.5, s * 0.5));
    ctx.strokeStyle = "rgba(59,13,46,0.2)"; ctx.lineWidth = lw * 0.6;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-s * 0.4 + i * s * 0.18, 0, s * 0.25, -0.9, 0.9); ctx.stroke(); }
    ctx.beginPath(); ctx.ellipse(-s * 0.05, s * 0.25, s * 0.22, s * 0.1, 0.5 + Math.sin(t * 6) * 0.2, 0, TAU); body(dark);
    headX = s * 0.35; headY = -s * 0.08; hs = s * 0.75;
  } else if (stage === 2) {
    // humps behind the head
    for (const [x, h] of [[-1.25, 0.32], [-0.7, 0.42]]) {
      ctx.beginPath(); ctx.moveTo(x * s - s * 0.28, s * 0.35);
      ctx.bezierCurveTo(x * s - s * 0.25, -h * s * 1.4 + Math.sin(t * 2 + x) * s * 0.05, x * s + s * 0.25, -h * s * 1.4 + Math.sin(t * 2 + x) * s * 0.05, x * s + s * 0.28, s * 0.35);
      body(grad(-s * 0.6, s * 0.4));
      ctx.fillStyle = "#fde68a";
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(x * s + i * s * 0.12 - s * 0.05, -h * s * 0.98 + Math.abs(i) * s * 0.07); ctx.lineTo(x * s + i * s * 0.12, -h * s * 1.25 + Math.abs(i) * s * 0.07); ctx.lineTo(x * s + i * s * 0.12 + s * 0.05, -h * s * 0.98 + Math.abs(i) * s * 0.07); ctx.fill(); }
    }
    ctx.beginPath(); ctx.moveTo(-s * 0.2, s * 0.4); ctx.quadraticCurveTo(-s * 0.1, -s * 0.5, s * 0.3, -s * 0.5); ctx.lineTo(s * 0.45, s * 0.4); ctx.closePath(); body(grad(-s * 0.6, s * 0.4));
    ctx.beginPath(); ctx.ellipse(s * 0.35, -s * 0.5, s * 0.5, s * 0.38, -0.1, 0, TAU); body(grad(-s * 0.9, -s * 0.1));
    for (const a of [-2.3, -1.8, -1.3]) { ctx.save(); ctx.translate(s * 0.15, -s * 0.75); ctx.rotate(a + Math.sin(t * 3 + a) * 0.1); ctx.beginPath(); ctx.moveTo(0, -s * 0.06); ctx.lineTo(s * 0.32, 0); ctx.lineTo(0, s * 0.06); ctx.closePath(); body("#f0abfc"); ctx.restore(); }
    headX = s * 0.45; headY = -s * 0.5; hs = s * 0.6;
  } else {
    // spout
    const sp = (Math.sin(t * 1.3) + 1) / 2;
    if (sp > 0.6) {
      ctx.fillStyle = "rgba(224,242,254,0.85)";
      for (let i = 0; i < 6; i++) { const k = (sp - 0.6) / 0.4; ctx.beginPath(); ctx.arc(-s * 0.15 + (i - 2.5) * s * 0.07 * k, -s * 0.75 - k * s * 0.4 + Math.abs(i - 2.5) * s * 0.05, s * 0.07, 0, TAU); ctx.fill(); }
    }
    ctx.beginPath(); ctx.moveTo(-s * 1.2, s * 0.35); ctx.bezierCurveTo(-s * 1.2, -s * 0.75, s * 0.9, -s * 0.85, s * 1.0, s * 0.35); ctx.closePath(); body(grad(-s * 0.7, s * 0.35));
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse(-s * 0.6 + i * s * 0.32, s * 0.15, s * 0.08, s * 0.03, 0, 0, TAU); ctx.fill(); }
    // little island on the back
    ctx.save(); ctx.translate(-s * 0.35, -s * 0.58); drawSnack(ctx, "palm", s * 0.45, t); ctx.restore();
    ctx.save(); ctx.translate(-s * 0.85, -s * 0.28);
    ctx.beginPath(); rr(ctx, -s * 0.12, -s * 0.12, s * 0.24, s * 0.16, s * 0.03); body("#fef3c7");
    ctx.beginPath(); ctx.moveTo(-s * 0.16, -s * 0.11); ctx.lineTo(0, -s * 0.24); ctx.lineTo(s * 0.16, -s * 0.11); ctx.closePath(); body("#ef4444");
    ctx.restore();
    headX = s * 0.55; headY = -s * 0.05; hs = s * 0.85;
  }
  // tint when sick
  // face
  ctx.save(); ctx.translate(headX, headY);
  const mood = st.mood || "neutral";
  if (st.sick > 0.01) {
    ctx.fillStyle = `rgba(132,204,22,${0.35 * st.sick})`;
    ctx.beginPath(); ctx.ellipse(0, 0, hs * 0.55, hs * 0.45, 0, 0, TAU); ctx.fill();
  }
  const er = hs * 0.16, ex = hs * 0.05, ey = -hs * 0.12;
  const eyeBlink = st.blink > 0;
  for (const dx of [-hs * 0.12, hs * 0.22]) {
    if (mood === "grimace" || mood === "hurt") {
      ctx.strokeStyle = INK; ctx.lineWidth = er * 0.35; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(ex + dx - er * 0.7, ey - er * 0.6); ctx.lineTo(ex + dx + er * 0.6, ey); ctx.lineTo(ex + dx - er * 0.7, ey + er * 0.6); ctx.stroke();
    } else if (mood === "happy" || eyeBlink) {
      ctx.strokeStyle = INK; ctx.lineWidth = er * 0.35; ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(ex + dx, ey + er * 0.3, er * 0.7, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(ex + dx, ey, er, 0, TAU); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = er * 0.2; ctx.strokeStyle = INK; ctx.stroke();
      const ly = mood === "sad" ? er * 0.35 : 0;
      ctx.beginPath(); ctx.arc(ex + dx + er * 0.3 + (st.lookX || 0) * er * 0.2, ey + ly, er * 0.55, 0, TAU); ctx.fillStyle = INK; ctx.fill();
      ctx.beginPath(); ctx.arc(ex + dx + er * 0.1, ey - er * 0.3, er * 0.2, 0, TAU); ctx.fillStyle = "#fff"; ctx.fill();
      if (mood === "sad") { ctx.strokeStyle = INK; ctx.lineWidth = er * 0.25; ctx.beginPath(); ctx.moveTo(ex + dx - er, ey - er * 1.1); ctx.lineTo(ex + dx + er, ey - er * 1.5); ctx.stroke(); }
    }
  }
  ctx.fillStyle = "rgba(244,63,94,0.35)";
  ctx.beginPath(); ctx.ellipse(ex + hs * 0.02, ey + er * 1.7, er * 0.8, er * 0.45, 0, 0, TAU); ctx.fill();
  // mouth (on the right side of the face)
  const mx = hs * 0.38, my = hs * 0.12, mo = st.mouth || 0;
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, hs * 0.04); ctx.lineCap = "round";
  if (mo > 0.05 || mood === "burp") {
    const open = Math.max(mo, mood === "burp" ? 0.7 : 0);
    ctx.beginPath(); ctx.ellipse(mx - hs * 0.05, my, hs * 0.14, hs * 0.04 + open * hs * 0.16, 0, 0, TAU);
    ctx.fillStyle = "#7f1d1d"; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(mx - hs * 0.05, my + open * hs * 0.08, hs * 0.08, hs * 0.04 * open, 0, 0, TAU); ctx.fillStyle = "#fb7185"; ctx.fill();
  } else if (mood === "grimace" || mood === "hurt") {
    ctx.beginPath(); ctx.moveTo(mx - hs * 0.2, my);
    for (let i = 1; i <= 4; i++) ctx.lineTo(mx - hs * 0.2 + i * hs * 0.07, my + (i % 2 ? -1 : 1) * hs * 0.04);
    ctx.stroke();
  } else if (mood === "sad") {
    ctx.beginPath(); ctx.arc(mx - hs * 0.05, my + hs * 0.1, hs * 0.12, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(mx - hs * 0.07, my - hs * 0.06, hs * 0.14, 0.3, Math.PI - 0.5); ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

// ------------------------------------------------------------ backdrops
// Draws the outside world into (0,0,w,h). Returns the water line y.
export function drawBackdrop(ctx, stage, w, h, t, deco, wlFrac) {
  const wl = h * (wlFrac || (stage === 0 ? 0.52 : stage === 3 ? 0.58 : 0.55));
  const skies = [["#fef9c3", "#bbf7d0"], ["#e0f2fe", "#bae6fd"], ["#dbeafe", "#93c5fd"], ["#fde68a", "#fb7185"]];
  const waters = [["#4ade80", "#166534"], ["#38bdf8", "#0c4a6e"], ["#2563eb", "#172554"], ["#7c3aed", "#1e1b4b"]];
  const [s0, s1] = skies[stage];
  let g = ctx.createLinearGradient(0, 0, 0, wl);
  g.addColorStop(0, s1); g.addColorStop(1, s0);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, wl + 1);
  if (stage === 3) {
    const sun = ctx.createRadialGradient(w * 0.75, wl, 0, w * 0.75, wl, h * 0.5);
    sun.addColorStop(0, "rgba(255,247,237,1)"); sun.addColorStop(0.15, "rgba(254,215,170,0.9)"); sun.addColorStop(1, "rgba(254,215,170,0)");
    ctx.fillStyle = sun; ctx.fillRect(0, 0, w, wl);
  } else {
    ctx.beginPath(); ctx.arc(w * 0.82, h * 0.16, h * 0.08, 0, TAU); ctx.fillStyle = "#fef08a"; ctx.fill();
  }
  // clouds
  ctx.fillStyle = stage === 3 ? "rgba(255,237,213,0.8)" : "rgba(255,255,255,0.85)";
  for (let i = 0; i < 4; i++) {
    const x = ((i * 0.31 + t * 0.008 * (1 + i * 0.3)) % 1.3 - 0.15) * w, y = h * (0.08 + (i % 3) * 0.08), s = h * 0.05 * (1 + (i % 2) * 0.5);
    ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.arc(x + s, y + s * 0.2, s * 0.8, 0, TAU); ctx.arc(x - s, y + s * 0.25, s * 0.7, 0, TAU); ctx.fill();
  }
  // far scenery
  if (stage === 0) {
    ctx.fillStyle = "#4d7c0f";
    for (let i = 0; i < 7; i++) { const x = (i / 6) * w; ctx.beginPath(); ctx.arc(x, wl, h * (0.12 + ((i * 7) % 3) * 0.04), Math.PI, 0); ctx.fill(); }
    ctx.fillStyle = "#65a30d";
    for (let i = 0; i < 5; i++) { const x = ((i + 0.5) / 5) * w; ctx.beginPath(); ctx.arc(x, wl, h * 0.09, Math.PI, 0); ctx.fill(); }
  } else if (stage === 1) {
    ctx.fillStyle = "#86efac"; ctx.beginPath(); ctx.moveTo(0, wl);
    for (let i = 0; i <= 8; i++) ctx.lineTo((i / 8) * w, wl - h * (0.12 + 0.08 * Math.sin(i * 1.7)));
    ctx.lineTo(w, wl); ctx.fill();
    ctx.fillStyle = "#15803d";
    for (let i = 0; i < 9; i++) { const x = (i / 8) * w; ctx.beginPath(); ctx.moveTo(x - h * 0.03, wl - h * 0.1); ctx.lineTo(x, wl - h * 0.24); ctx.lineTo(x + h * 0.03, wl - h * 0.1); ctx.fill(); }
  } else if (stage === 2) {
    ctx.fillStyle = "rgba(30,58,138,0.35)";
    const bx = ((t * 0.01) % 1.4 - 0.2) * w;
    ctx.beginPath(); ctx.moveTo(bx - h * 0.06, wl - h * 0.01); ctx.lineTo(bx + h * 0.06, wl - h * 0.01); ctx.lineTo(bx + h * 0.04, wl + h * 0.01); ctx.lineTo(bx - h * 0.04, wl + h * 0.01); ctx.fill();
    ctx.beginPath(); ctx.moveTo(bx, wl - h * 0.01); ctx.lineTo(bx, wl - h * 0.09); ctx.lineTo(bx + h * 0.04, wl - h * 0.02); ctx.fill();
  } else {
    ctx.strokeStyle = "rgba(76,5,25,0.6)"; ctx.lineWidth = Math.max(1, h * 0.006); ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const x = ((i * 0.27 + t * 0.02) % 1.2) * w, y = h * (0.15 + i * 0.06), f = Math.sin(t * 6 + i) * h * 0.012, s = h * 0.025;
      ctx.beginPath(); ctx.moveTo(x - s, y + f); ctx.quadraticCurveTo(x - s * 0.5, y - s * 0.4, x, y); ctx.quadraticCurveTo(x + s * 0.5, y - s * 0.4, x + s, y + f); ctx.stroke();
    }
  }
  // water
  g = ctx.createLinearGradient(0, wl, 0, h);
  g.addColorStop(0, waters[stage][0]); g.addColorStop(1, waters[stage][1]);
  ctx.fillStyle = g; ctx.fillRect(0, wl, w, h - wl);
  ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = Math.max(1, h * 0.008); ctx.lineCap = "round";
  const speed = stage === 1 ? 0.12 : 0.03;
  for (let i = 0; i < 10; i++) {
    const y = wl + (h - wl) * ((i * 0.37) % 1) + h * 0.02;
    const x = (((i * 0.53) + t * speed * (1 + (i % 3) * 0.3)) % 1.2 - 0.1) * w;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + h * 0.04, y - h * 0.015, x + h * 0.08, y); ctx.stroke();
  }
  if (stage === 0 && deco) {
    for (const [fx, fy, s] of [[0.12, 0.78, 0.09], [0.88, 0.7, 0.07], [0.62, 0.92, 0.1]]) {
      const x = fx * w, y = fy * h, r = s * h;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, 0.3, TAU - 0.1); ctx.closePath();
      ctx.save(); ctx.scale(1, 1); ctx.fillStyle = "#16a34a"; ctx.fill(); ctx.lineWidth = Math.max(1, r * 0.08); ctx.strokeStyle = "#14532d"; ctx.stroke(); ctx.restore();
    }
    ctx.strokeStyle = "#3f6212"; ctx.lineWidth = Math.max(2, h * 0.012);
    for (let i = 0; i < 5; i++) { const x = w * (0.02 + i * 0.025); ctx.beginPath(); ctx.moveTo(x, h); ctx.quadraticCurveTo(x + Math.sin(t + i) * h * 0.02, h * 0.7, x + h * 0.01, h * 0.48 + i * h * 0.03); ctx.stroke(); }
    ctx.fillStyle = "#78350f";
    for (let i = 0; i < 3; i++) { const x = w * (0.045 + i * 0.03); ctx.beginPath(); ctx.ellipse(x, h * (0.52 + i * 0.03), h * 0.012, h * 0.04, 0, 0, TAU); ctx.fill(); }
  }
  if (stage === 1) {
    ctx.fillStyle = "#78716c";
    for (const [fx, s] of [[0.1, 0.06], [0.9, 0.08], [0.75, 0.04]]) { ctx.beginPath(); ctx.ellipse(fx * w, wl + h * 0.02, s * h * 1.4, s * h, 0, Math.PI, 0); ctx.fill(); }
  }
  return wl;
}

// A water band drawn in front of the creature so it looks like it swims.
export function drawWaterFront(ctx, stage, w, h, wl, t) {
  const waters = ["rgba(34,197,94,0.55)", "rgba(14,165,233,0.5)", "rgba(37,99,235,0.55)", "rgba(109,40,217,0.5)"];
  ctx.beginPath(); ctx.moveTo(0, h);
  for (let i = 0; i <= 30; i++) { const x = (i / 30) * w; ctx.lineTo(x, wl + Math.sin(i * 0.8 + t * 2.2) * h * 0.012); }
  ctx.lineTo(w, h); ctx.closePath();
  ctx.fillStyle = waters[stage]; ctx.fill();
  ctx.beginPath();
  for (let i = 0; i <= 30; i++) { const x = (i / 30) * w; const y = wl + Math.sin(i * 0.8 + t * 2.2) * h * 0.012; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.strokeStyle = "rgba(255,255,255,0.6)"; ctx.lineWidth = Math.max(1, h * 0.01); ctx.stroke();
}

// Little icons for the HUD.
export function drawIcon(ctx, kind, x, y, s) {
  ctx.save(); ctx.translate(x, y);
  const lw = Math.max(1, s * 0.14);
  if (kind === "hunger") {
    ctx.beginPath(); ctx.moveTo(-s * 0.2, -s * 0.8); ctx.bezierCurveTo(s * 0.9, -s * 0.9, s * 0.9, s * 0.8, 0, s * 0.75); ctx.bezierCurveTo(-s * 0.9, s * 0.7, -s * 0.8, -s * 0.1, -s * 0.2, -s * 0.2); ctx.closePath();
    fillStroke(ctx, "#fb923c", lw);
  } else if (kind === "happy") {
    ball(ctx, 0, 0, s * 0.8, "#fef08a", "#eab308", lw);
    ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(0, s * 0.05, s * 0.4, 0.4, Math.PI - 0.4); ctx.stroke();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(-s * 0.25, -s * 0.2, s * 0.1, 0, TAU); ctx.arc(s * 0.25, -s * 0.2, s * 0.1, 0, TAU); ctx.fill();
  } else if (kind === "health") {
    ctx.beginPath(); ctx.moveTo(0, s * 0.75); ctx.bezierCurveTo(-s * 1.1, 0, -s * 0.6, -s * 0.95, 0, -s * 0.35); ctx.bezierCurveTo(s * 0.6, -s * 0.95, s * 1.1, 0, 0, s * 0.75); ctx.closePath();
    fillStroke(ctx, "#f43f5e", lw);
    shine(ctx, -s * 0.35, -s * 0.3, s * 0.15, s * 0.08, 0.7);
  } else if (kind === "coin") {
    drawThing(ctx, "coin", s * 0.8, 0);
  } else if (kind === "growth") {
    ctx.beginPath(); ctx.moveTo(0, -s * 0.85); ctx.lineTo(s * 0.7, 0); ctx.lineTo(s * 0.3, 0); ctx.lineTo(s * 0.3, s * 0.8); ctx.lineTo(-s * 0.3, s * 0.8); ctx.lineTo(-s * 0.3, 0); ctx.lineTo(-s * 0.7, 0); ctx.closePath();
    fillStroke(ctx, "#a3e635", lw);
  }
  ctx.restore();
}

export { star, ball, shine };
