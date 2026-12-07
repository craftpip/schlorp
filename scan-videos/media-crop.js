// Non-destructive image crops.
//
// A crop is only a rectangle: the original file is never touched. The UI
// shows the cropped part everywhere; removing the entry shows the original
// again. Rects are fractions of the original image (0..1, top-left origin),
// stored by media-relative path ("a/b/x.png") in one JSON file at the app
// root: { updatedAt, crops: { [rel]: { x, y, w, h } } }.
// Renames/moves/deletes are mirrored so crops follow their files.

const fs = require("fs/promises");
const path = require("path");
const { normRel } = require("./media-compare");

const MIN_SIDE = 0.01; // a crop keeps at least 1% of each side

// → { x, y, w, h } rounded to 5 decimals, or null when invalid.
// A rect covering the whole image is "full" (the same as no crop).
function normRect(rect) {
  if (!rect || typeof rect !== "object") return null;
  const n = ["x", "y", "w", "h"].map((k) => Number(rect[k]));
  if (n.some((v) => !Number.isFinite(v))) return null;
  let [x, y, w, h] = n;
  if (w <= 0 || h <= 0) return null;
  x = Math.min(1, Math.max(0, x));
  y = Math.min(1, Math.max(0, y));
  w = Math.min(w, 1 - x);
  h = Math.min(h, 1 - y);
  if (w < MIN_SIDE || h < MIN_SIDE) return null;
  const r5 = (v) => Math.round(v * 1e5) / 1e5;
  return { x: r5(x), y: r5(y), w: r5(w), h: r5(h) };
}
const isFullRect = (r) => !!r && r.x <= 0.0005 && r.y <= 0.0005 && r.w >= 0.999 && r.h >= 0.999;

function createCropStore({ file }) {
  let cache = null;
  let chain = Promise.resolve();
  const serial = (fn) => {
    const run = chain.then(fn, fn);
    chain = run.then(() => {}, () => {});
    return run;
  };
  async function load() {
    if (cache) return cache;
    try {
      const parsed = JSON.parse(await fs.readFile(file, "utf8"));
      cache = {};
      const raw = parsed && parsed.crops && typeof parsed.crops === "object" ? parsed.crops : {};
      for (const k of Object.keys(raw)) {
        const key = normRel(k), rect = normRect(raw[k]);
        if (key && rect && !isFullRect(rect)) cache[key] = rect;
      }
    } catch (e) {
      if (!e || e.code !== "ENOENT") console.error("[mediacrop] load failed:", e && e.message);
      cache = {};
    }
    return cache;
  }
  async function save() {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}`;
    await fs.writeFile(tmp, JSON.stringify({ updatedAt: new Date().toISOString(), crops: cache || {} }), "utf8");
    await fs.rename(tmp, file);
  }
  // Apply fn(crops) → true when changed; saves only on change.
  const mutate = (fn) => serial(async () => {
    const crops = await load();
    const changed = fn(crops);
    if (changed) await save();
    return changed;
  });

  return {
    async all() { return { ...(await load()) }; },
    async get(rel) { const c = await load(); return c[normRel(rel)] || null; },
    // Set (or replace) a file's crop. A full-image rect clears it. → stored rect or null.
    async set(rel, rect) {
      const r = normRel(rel), n = normRect(rect);
      if (!r) throw new Error("file required");
      if (!n) throw new Error("invalid crop rect");
      const stored = isFullRect(n) ? null : n;
      await mutate((c) => {
        if (!stored) { if (!(r in c)) return false; delete c[r]; return true; }
        const cur = c[r];
        if (cur && cur.x === n.x && cur.y === n.y && cur.w === n.w && cur.h === n.h) return false;
        c[r] = n; return true;
      });
      return stored;
    },
    // Back to the original image.
    clear(rel) {
      const r = normRel(rel);
      return mutate((c) => { if (!(r in c)) return false; delete c[r]; return true; });
    },
    // A file moved/renamed.
    rename(oldRel, newRel) {
      const o = normRel(oldRel), n = normRel(newRel);
      if (!o || !n || o === n) return Promise.resolve(false);
      return mutate((c) => { if (!(o in c)) return false; c[n] = c[o]; delete c[o]; return true; });
    },
    // A folder moved/renamed: rewrite every path under it.
    renamePrefix(oldDir, newDir) {
      const o = normRel(oldDir), n = normRel(newDir);
      if (!o || !n || o === n) return Promise.resolve(false);
      return mutate((c) => {
        let changed = false;
        for (const k of Object.keys(c)) {
          if (!k.startsWith(`${o}/`)) continue;
          c[`${n}/${k.slice(o.length + 1)}`] = c[k]; delete c[k]; changed = true;
        }
        return changed;
      });
    },
    // A file (or, with prefix, a folder) is gone.
    forget(rel, { prefix = false } = {}) {
      const r = normRel(rel);
      if (!r) return Promise.resolve(false);
      return mutate((c) => {
        let changed = false;
        for (const k of Object.keys(c)) if (k === r || (prefix && k.startsWith(`${r}/`))) { delete c[k]; changed = true; }
        return changed;
      });
    },
  };
}

module.exports = { createCropStore, normRect, isFullRect };
