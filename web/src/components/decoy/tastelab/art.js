// Shared hand-drawn art: flavour items, goo drops, small icons. Used by the
// game renderer and by the menus (drawn into little canvases).

export const TAU = Math.PI * 2;

export function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function glow(ctx, x, y, r, color, a = 0.5) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, withA(color, a));
  g.addColorStop(1, withA(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

export function withA(hex, a) {
  if (hex.startsWith("rgba")) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const c = [16, 8, 0].map((s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

// Draw one flavour item centred on x,y. s = nominal size (about 22).
export function drawFlavour(ctx, type, x, y, s, t = 0, opts = {}) {
  ctx.save();
  ctx.translate(x, y);
  const k = s / 22;
  ctx.scale(k, k);
  if (opts.glow !== false) {
    const col = { chili: "#ff6a3d", honey: "#ffc94a", soda: "#7fe0ff", ice: "#bfeaff", salt: "#ffe3dc" }[type];
    glow(ctx, 0, 0, 20, col, 0.45);
  }
  if (opts.silhouette) {
    ctx.globalAlpha = 1;
  }
  const sil = opts.silhouette;
  const S = (c) => (sil ? "#4a3b36" : c);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (type) {
    case "chili": {
      ctx.rotate(-0.35);
      // body
      ctx.beginPath();
      ctx.moveTo(-7, -6);
      ctx.bezierCurveTo(-2, -10, 6, -8, 7, -3);
      ctx.bezierCurveTo(8, 5, 2, 12, -8, 12);
      ctx.bezierCurveTo(-3, 8, -1, 4, -7, -6);
      ctx.closePath();
      const gr = ctx.createLinearGradient(-6, -8, 6, 10);
      gr.addColorStop(0, S("#ff5b3a"));
      gr.addColorStop(1, S("#b81c1c"));
      ctx.fillStyle = gr;
      ctx.fill();
      ctx.strokeStyle = S("#7a1010");
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (!sil) {
        ctx.strokeStyle = "rgba(255,255,255,0.65)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-3, -6);
        ctx.quadraticCurveTo(3, -7, 4, -2);
        ctx.stroke();
      }
      // stem
      ctx.fillStyle = S("#3f9b3a");
      ctx.beginPath();
      ctx.ellipse(-4, -8, 5, 2.6, -0.3, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = S("#2e7a2b");
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -9);
      ctx.quadraticCurveTo(-5, -13, -1, -14);
      ctx.stroke();
      break;
    }
    case "honey": {
      // little honey pot with a drip
      const gr = ctx.createLinearGradient(-9, -6, 9, 10);
      gr.addColorStop(0, S("#ffcf5a"));
      gr.addColorStop(1, S("#d17a06"));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(-8, -4);
      ctx.bezierCurveTo(-12, 4, -8, 11, 0, 11);
      ctx.bezierCurveTo(8, 11, 12, 4, 8, -4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = S("#8a4a05");
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // rim
      ctx.fillStyle = S("#ffe08a");
      rr(ctx, -9, -8, 18, 5, 2.5);
      ctx.fill();
      ctx.stroke();
      // drip
      ctx.fillStyle = S("#f5a623");
      ctx.beginPath();
      ctx.moveTo(2, -4);
      ctx.quadraticCurveTo(3, 3, 4.5, 4);
      ctx.arc(3.5, 4.5, 1.8, 0, Math.PI);
      ctx.quadraticCurveTo(1.5, 2, 0, -4);
      ctx.fill();
      if (!sil) {
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.beginPath();
        ctx.ellipse(-4, 2, 1.8, 3.5, 0.3, 0, TAU);
        ctx.fill();
        // honeycomb hint
        ctx.strokeStyle = "rgba(140,70,0,0.45)";
        ctx.lineWidth = 0.9;
        hex(ctx, 3, 6, 2.2);
        hex(ctx, -1, 7.5, 2.2);
      }
      break;
    }
    case "soda": {
      // round fizzy bottle
      const gr = ctx.createLinearGradient(-8, 0, 8, 0);
      gr.addColorStop(0, S("#7ee0f5"));
      gr.addColorStop(0.5, S("#3fb6dc"));
      gr.addColorStop(1, S("#1f7fae"));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(-3, -11);
      ctx.lineTo(3, -11);
      ctx.lineTo(3, -6);
      ctx.bezierCurveTo(9, -4, 9, 0, 9, 4);
      ctx.lineTo(9, 9);
      ctx.quadraticCurveTo(9, 12, 6, 12);
      ctx.lineTo(-6, 12);
      ctx.quadraticCurveTo(-9, 12, -9, 9);
      ctx.lineTo(-9, 4);
      ctx.bezierCurveTo(-9, 0, -9, -4, -3, -6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = S("#155f86");
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = S("#ff5a5a");
      rr(ctx, -4, -14, 8, 4, 1.5);
      ctx.fill();
      if (!sil) {
        ctx.fillStyle = "#fff";
        rr(ctx, -9, 2, 18, 4, 1);
        ctx.globalAlpha = 0.8;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        for (let i = 0; i < 4; i++) {
          const ph = (t * 1.6 + i * 0.27) % 1;
          ctx.beginPath();
          ctx.arc(-4 + ((i * 7) % 9), 10 - ph * 18, 0.9 + ph * 0.8, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.fillRect(-6.5, -3, 2, 12);
      }
      break;
    }
    case "ice": {
      ctx.rotate(0.12);
      const gr = ctx.createLinearGradient(-9, -9, 9, 9);
      gr.addColorStop(0, S("#f2fbff"));
      gr.addColorStop(1, S("#8fcff5"));
      ctx.fillStyle = gr;
      rr(ctx, -9, -8, 18, 18, 4);
      ctx.fill();
      ctx.strokeStyle = S("#5aa7d6");
      ctx.lineWidth = 1.3;
      ctx.stroke();
      if (!sil) {
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        rr(ctx, -6, -5, 6, 4, 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(120,190,230,0.8)";
        ctx.beginPath();
        ctx.moveTo(-9, -3);
        ctx.lineTo(9, -3);
        ctx.moveTo(3, -8);
        ctx.lineTo(3, 10);
        ctx.stroke();
        star(ctx, 5, 5, 2.6 + Math.sin(t * 4) * 0.8, "#ffffff");
      }
      break;
    }
    case "salt": {
      ctx.beginPath();
      ctx.moveTo(-10, 4);
      ctx.lineTo(-6, -7);
      ctx.lineTo(2, -10);
      ctx.lineTo(9, -3);
      ctx.lineTo(10, 6);
      ctx.lineTo(3, 11);
      ctx.lineTo(-6, 10);
      ctx.closePath();
      const gr = ctx.createLinearGradient(-8, -10, 8, 10);
      gr.addColorStop(0, S("#fff5f2"));
      gr.addColorStop(1, S("#d9a8a0"));
      ctx.fillStyle = gr;
      ctx.fill();
      ctx.strokeStyle = S("#9a6a62");
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (!sil) {
        ctx.strokeStyle = "rgba(160,110,100,0.6)";
        ctx.beginPath();
        ctx.moveTo(-6, -7);
        ctx.lineTo(0, 1);
        ctx.lineTo(9, -3);
        ctx.moveTo(0, 1);
        ctx.lineTo(3, 11);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.moveTo(-5, -5);
        ctx.lineTo(1, -8);
        ctx.lineTo(-1, -3);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

function hex(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.stroke();
}

export function star(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - Math.PI / 2;
    const d = i % 2 ? r * 0.35 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
}

export function starShape(ctx, x, y, r, inner = 0.45) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU - Math.PI / 2;
    const d = i % 2 ? r * inner : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

// Pink jelly goo drop.
export function drawGoo(ctx, x, y, s, t = 0, filled = true) {
  ctx.save();
  ctx.translate(x, y);
  const k = s / 20;
  ctx.scale(k, k);
  if (filled) glow(ctx, 0, 2, 18, "#ff6fb5", 0.35);
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.bezierCurveTo(3, -5, 9, 0, 8, 5);
  ctx.bezierCurveTo(7, 11, -7, 11, -8, 5);
  ctx.bezierCurveTo(-9, 0, -3, -5, 0, -11);
  ctx.closePath();
  if (filled) {
    const gr = ctx.createRadialGradient(-2, 2, 1, 0, 3, 11);
    gr.addColorStop(0, "#ffb3d9");
    gr.addColorStop(0.55, "#ff5fa8");
    gr.addColorStop(1, "#c42a7a");
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.strokeStyle = "#9c1f60";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.ellipse(-3, 1, 1.8, 3, 0.4, 0, TAU);
    ctx.fill();
    star(ctx, 5, -3, 2 + Math.sin(t * 5) * 1, "rgba(255,255,255,0.9)");
  } else {
    ctx.setLineDash([2.5, 2.5]);
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

// Little blob portrait for menus.
export function drawBlobIcon(ctx, x, y, r, t = 0, color = "#8fdc4e") {
  ctx.save();
  const sq = 1 + Math.sin(t * 3) * 0.05;
  ctx.translate(x, y);
  ctx.scale(1 / sq, sq);
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * TAU;
    const w = 1 + Math.sin(a * 3 + t * 2) * 0.03;
    const px = Math.cos(a) * r * w;
    let py = Math.sin(a) * r * w * 0.92;
    if (py > r * 0.75) py = r * 0.75;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
  const gr = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.1);
  gr.addColorStop(0, mix(color, "#ffffff", 0.5));
  gr.addColorStop(0.6, color);
  gr.addColorStop(1, mix(color, "#1f4a14", 0.45));
  ctx.fillStyle = gr;
  ctx.fill();
  ctx.lineWidth = r * 0.07;
  ctx.strokeStyle = mix(color, "#14320c", 0.55);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.4, -r * 0.45, r * 0.22, r * 0.12, -0.5, 0, TAU);
  ctx.fill();
  const blink = (t % 3.2) < 0.12 ? 0.15 : 1;
  for (const sx of [-1, 1]) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(sx * r * 0.3, -r * 0.12, r * 0.2, r * 0.24 * blink, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#1d1a24";
    ctx.beginPath();
    ctx.ellipse(sx * r * 0.3 + r * 0.05, -r * 0.08, r * 0.1, r * 0.12 * blink, 0, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = "#1d1a24";
  ctx.lineWidth = r * 0.06;
  ctx.beginPath();
  ctx.arc(0, r * 0.18, r * 0.16, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.restore();
}
