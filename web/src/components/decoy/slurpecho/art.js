// Slurp Echo — palette and small drawing helpers shared by the board, the
// title screen and the level map.

export const PAL = {
  bg0: "#070b18",
  bg1: "#0d1630",
  bg2: "#132245",
  floorA: "#173440",
  floorB: "#15303b",
  floorEdge: "#0c1d26",
  floorHi: "rgba(140,230,230,0.07)",
  wallTop: "#223258",
  wallTopHi: "#2e4474",
  wallFront: "#141e3a",
  wallFrontLo: "#0d1429",
  pipe: "#2f7d86",
  pipeHi: "#64c7c9",
  copper: "#b9743f",
  copperHi: "#e8a466",
  goo: "#b6ff5c",
  gooDeep: "#5fd13a",
  live: "#9dffb5",
  liveDeep: "#2fd27e",
  ink: "#e9f6ff",
  muted: "#8aa1c8",
  steam: "rgba(230,240,255,0.55)",
  warn: "#ff9a3c",
};

// channel colours: pink, gold, violet
export const CH = [
  { main: "#ff5fa2", deep: "#a3245c", glow: "rgba(255,95,162,", name: "pink" },
  { main: "#ffcc4d", deep: "#a3731a", glow: "rgba(255,204,77,", name: "gold" },
  { main: "#9f8cff", deep: "#4c3aa8", glow: "rgba(159,140,255,", name: "violet" },
];

// echo hues, oldest first
export const ECHO = [
  { main: "#6fe6ff", rgb: "111,230,255" },
  { main: "#c49bff", rgb: "196,155,255" },
  { main: "#ff9bd2", rgb: "255,155,210" },
  { main: "#ffd27a", rgb: "255,210,122" },
];

export function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function glow(ctx, x, y, r, rgba0, rgba1 = "rgba(0,0,0,0)") {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba0);
  g.addColorStop(1, rgba1);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// The blob body. cx, base = bottom centre; s = tile size; sq = squash (-1..1);
// look = [dx, dy]; mode "live" | "echo"; color for echoes.
export function drawBlob(ctx, cx, base, s, opt) {
  const { sq = 0, look = [0, 0.2], mode = "live", rgb = "111,230,255", t = 0, alpha = 1, blink = false } = opt;
  const wob = Math.sin(t * 3.1) * 0.02;
  const w = s * 0.74 * (1 + sq * 0.28 + wob);
  const h = s * 0.6 * (1 - sq * 0.3 - wob);
  ctx.save();
  ctx.globalAlpha = alpha;
  // shadow
  ctx.fillStyle = mode === "live" ? "rgba(0,0,0,0.35)" : `rgba(${rgb},0.10)`;
  ctx.beginPath();
  ctx.ellipse(cx, base + s * 0.02, w * 0.52, s * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, base);
    ctx.bezierCurveTo(cx - w / 2 - s * 0.02, base - h * 1.32, cx + w / 2 + s * 0.02, base - h * 1.32, cx + w / 2, base);
    ctx.quadraticCurveTo(cx, base + s * 0.07, cx - w / 2, base);
    ctx.closePath();
  };
  if (mode === "live") {
    const g = ctx.createRadialGradient(cx - w * 0.2, base - h * 0.85, s * 0.04, cx, base - h * 0.4, w * 0.75);
    g.addColorStop(0, "#f2fff4");
    g.addColorStop(0.25, PAL.live);
    g.addColorStop(1, PAL.liveDeep);
    path();
    ctx.fillStyle = g;
    ctx.shadowColor = "rgba(120,255,170,0.55)";
    ctx.shadowBlur = s * 0.35;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1, s * 0.03);
    ctx.strokeStyle = "rgba(20,90,60,0.6)";
    ctx.stroke();
  } else {
    const g = ctx.createRadialGradient(cx - w * 0.2, base - h * 0.85, s * 0.03, cx, base - h * 0.4, w * 0.8);
    g.addColorStop(0, `rgba(255,255,255,0.55)`);
    g.addColorStop(0.35, `rgba(${rgb},0.38)`);
    g.addColorStop(1, `rgba(${rgb},0.16)`);
    path();
    ctx.fillStyle = g;
    ctx.shadowColor = `rgba(${rgb},0.9)`;
    ctx.shadowBlur = s * 0.45;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1, s * 0.028);
    ctx.strokeStyle = `rgba(${rgb},0.85)`;
    ctx.stroke();
  }
  // gloss
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.22, base - h * 0.88, w * 0.11, h * 0.08, -0.5, 0, Math.PI * 2);
  ctx.fill();
  // eyes
  const ey = base - h * 0.56;
  const ex = s * 0.12 * (1 + sq * 0.2);
  for (const sgn of [-1, 1]) {
    const x = cx + sgn * ex + look[0] * s * 0.05;
    ctx.fillStyle = mode === "live" ? "#ffffff" : `rgba(255,255,255,0.75)`;
    ctx.beginPath();
    if (blink) ctx.ellipse(x, ey, s * 0.07, s * 0.015, 0, 0, Math.PI * 2);
    else ctx.ellipse(x, ey, s * 0.068, s * 0.085, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!blink) {
      ctx.fillStyle = mode === "live" ? "#0e2a22" : `rgba(10,30,50,0.8)`;
      ctx.beginPath();
      ctx.arc(x + look[0] * s * 0.03, ey + look[1] * s * 0.035, s * 0.036, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawGooDrop(ctx, x, y, r, t, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = "lighter";
  glow(ctx, x, y + r * 0.2, r * 3.2, "rgba(170,255,90,0.28)");
  ctx.globalCompositeOperation = "source-over";
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.2, r * 0.1, x, y + r * 0.3, r * 1.3);
  g.addColorStop(0, "#f6ffd8");
  g.addColorStop(0.35, PAL.goo);
  g.addColorStop(1, PAL.gooDeep);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.55);
  ctx.bezierCurveTo(x + r * 0.35, y - r * 0.9, x + r, y - r * 0.35, x + r, y + r * 0.25);
  ctx.arc(x, y + r * 0.25, r, 0, Math.PI);
  ctx.bezierCurveTo(x - r, y - r * 0.35, x - r * 0.35, y - r * 0.9, x, y - r * 1.55);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.35, y, r * 0.16, r * 0.28, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
