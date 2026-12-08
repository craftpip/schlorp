"use strict";
// Hidden folder names (encrypted folders). Locking a folder renames it — and
// every folder inside it — to a random code (same alphabet as file code
// names); its real name is sealed in a tiny encrypted file inside the folder
// (DIRNAME_FILE: an XDLENC03 file with empty content whose name block holds
// the folder's name, so only the vault's private key can read it). Unlocking
// restores the names. Sealing needs only the public key, reading the private
// key — like file names (plan 041).
//
// Media-relative paths are stored in several JSON files (playlists, sizes,
// custom order, compare/crop links, download queues, saved-sync lists); the
// pure rewrite helpers here move every path under a renamed folder.

const fs = require("fs/promises");
const path = require("path");
const mc = require("./media-crypto");

const DIRNAME_FILE = ".schlorp-dirname";

// ---- path helpers (pure) ----
function normRel(p) {
  return String(p == null ? "" : p).replace(/\\/g, "/").split("/").filter(Boolean).join("/");
}
// `value` moved from under oldRel to under newRel? Returns the new path, or
// null when value is not oldRel or inside it.
function rewriteRel(value, oldRel, newRel) {
  const v = normRel(value);
  const o = normRel(oldRel);
  const n = normRel(newRel);
  if (!o || !v) return null;
  if (v === o) return n;
  if (v.startsWith(`${o}/`)) return `${n}/${v.slice(o.length + 1)}`;
  return null;
}
// Same, for a path relative to `base` (e.g. a flat-view key): rewritten only
// when the renamed folder sits inside base.
function rewriteRelUnder(value, base, oldRel, newRel) {
  const b = normRel(base);
  const o = normRel(oldRel);
  const n = normRel(newRel);
  if (b && !(o.startsWith(`${b}/`) && n.startsWith(`${b}/`))) return null;
  const strip = (x) => (b ? x.slice(b.length + 1) : x);
  return rewriteRel(value, strip(o), strip(n));
}

// .mediaorder.json: scope keys "folder:<f>" / "flat:<f>" and, for flat
// scopes, the keys inside (relative to <f>); movedSlots mirrors both.
// Mutates in place; returns true when anything changed.
function rewriteMediaorder(scopes, movedSlots, oldRel, newRel) {
  let mutated = false;
  const moveScopeKey = (key) => {
    const m = /^(folder|flat):(.*)$/.exec(key);
    if (!m) return key;
    const r = rewriteRel(m[2], oldRel, newRel);
    return r == null ? key : `${m[1]}:${r}`;
  };
  const rewriteEntries = (key, list) => {
    const m = /^flat:(.*)$/.exec(key);
    if (!m) return list;
    return list.map((k) => {
      const r = rewriteRelUnder(k, m[1], oldRel, newRel);
      if (r != null && r !== k) { mutated = true; return r; }
      return k;
    });
  };
  for (const store of [scopes, movedSlots]) {
    if (!store || typeof store !== "object") continue;
    for (const key of Object.keys(store)) {
      const val = store[key];
      const nk = moveScopeKey(key);
      let nv = val;
      if (Array.isArray(val)) nv = rewriteEntries(key, val);
      else if (val && typeof val === "object" && /^flat:/.test(key)) {
        nv = {};
        for (const [k, idx] of Object.entries(val)) {
          const r = rewriteRelUnder(k, key.slice(5), oldRel, newRel);
          if (r != null && r !== k) mutated = true;
          nv[r != null ? r : k] = idx;
        }
      }
      if (nk !== key) { delete store[key]; mutated = true; }
      store[nk] = nv;
    }
  }
  return mutated;
}

// ---- sealing ----
async function sealDirName(dir, realName, publicKey) {
  const dest = path.join(dir, DIRNAME_FILE);
  const tmp = path.join(dir, `.${DIRNAME_FILE.slice(1)}.tmp-${process.pid}-${Date.now()}`);
  await mc.encryptIterableToFile([], tmp, publicKey, { name: String(realName) });
  try {
    await fs.rename(tmp, dest);
  } catch (e) {
    await fs.unlink(tmp).catch(() => {});
    throw e;
  }
}
async function isHiddenDir(dir) {
  const st = await fs.stat(path.join(dir, DIRNAME_FILE)).catch(() => null);
  return !!(st && st.isFile());
}

// Folders under root (root included), deepest first. Skips dot-folders and
// symlinks, like the file lock walk.
async function listDirsDeepestFirst(root, maxDepth = 32) {
  const out = [];
  const walk = async (dir, depth) => {
    out.push({ dir, depth });
    if (depth >= maxDepth) return;
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const en of entries) {
      if (!en.isDirectory() || en.isSymbolicLink() || en.name.startsWith(".")) continue;
      await walk(path.join(dir, en.name), depth + 1);
    }
  };
  await walk(root, 0);
  return out.sort((a, b) => b.depth - a.depth).map((x) => x.dir);
}

async function exists(p) {
  return !!(await fs.lstat(p).catch(() => null));
}
async function uniqueDirName(parent, wanted) {
  if (!(await exists(path.join(parent, wanted)))) return wanted;
  for (let i = 1; i < 1000; i++) {
    const n = `${wanted} (${i})`;
    if (!(await exists(path.join(parent, n)))) return n;
  }
  throw new Error(`no free name for ${wanted}`);
}

// vault: the media vault (fileName(), encryptKey(), ensureCopyFor()).
// onRenamed(oldRel, newRel): called after each folder rename so the caller
// can move path-keyed metadata.
function createDirNames({ mediaDir, vault, onRenamed }) {
  const relOf = (full) => path.relative(mediaDir, full).split(path.sep).join("/");
  // A mount point (drive root) can't be renamed; the media root never is.
  const renamable = async (dir) => {
    if (path.resolve(dir) === path.resolve(mediaDir)) return false;
    const [a, b] = await Promise.all([fs.stat(dir).catch(() => null), fs.stat(path.dirname(dir)).catch(() => null)]);
    return !!(a && b && a.dev === b.dev);
  };

  async function realNameOf(dir) {
    if (!(await isHiddenDir(dir))) return null;
    return vault.fileName(path.join(dir, DIRNAME_FILE)).catch(() => null);
  }

  // Lock: every folder from root down gets a code name. Returns [{from,to}].
  async function hideTree(root, { shouldStop } = {}) {
    const publicKey = await vault.encryptKey();
    const moves = [];
    for (const dir of await listDirsDeepestFirst(root)) {
      if (shouldStop && shouldStop()) break;
      if (!(await renamable(dir)) || (await isHiddenDir(dir))) continue;
      if (typeof vault.ensureCopyFor === "function") await vault.ensureCopyFor(path.join(dir, DIRNAME_FILE)).catch(() => {});
      await sealDirName(dir, path.basename(dir), publicKey);
      const parent = path.dirname(dir);
      let code = mc.codeName();
      for (let i = 0; i < 20 && (await exists(path.join(parent, code))); i++) code = mc.codeName();
      const to = path.join(parent, code);
      try {
        await fs.rename(dir, to);
      } catch (e) {
        await fs.unlink(path.join(dir, DIRNAME_FILE)).catch(() => {});
        throw e;
      }
      const move = { from: relOf(dir), to: relOf(to) };
      moves.push(move);
      if (onRenamed) await onRenamed(move.from, move.to);
    }
    return moves;
  }

  // Unlock: hidden folders from root down get their real names back
  // (collisions → "name (1)"). Needs the private key (vault open).
  async function revealTree(root, { shouldStop } = {}) {
    const moves = [];
    for (const dir of await listDirsDeepestFirst(root)) {
      if (shouldStop && shouldStop()) break;
      if (!(await isHiddenDir(dir))) continue;
      const real = await realNameOf(dir);
      if (!real) {
        const e = new Error("media vault is locked — unlock it to restore folder names");
        e.status = 423;
        throw e;
      }
      const parent = path.dirname(dir);
      let to = dir;
      if (real !== path.basename(dir)) {
        to = path.join(parent, await uniqueDirName(parent, real));
        await fs.rename(dir, to);
      }
      await fs.unlink(path.join(to, DIRNAME_FILE)).catch(() => {});
      if (to !== dir) {
        const move = { from: relOf(dir), to: relOf(to) };
        moves.push(move);
        if (onRenamed) await onRenamed(move.from, move.to);
      }
    }
    return moves;
  }

  // Rename a hidden folder: only its sealed name changes (the code stays).
  async function renameHidden(dir, newName) {
    const publicKey = await vault.encryptKey();
    await sealDirName(dir, newName, publicKey);
  }

  // Display form of a media-relative path: hidden folders by real name while
  // the vault is open. `cache` (Map rel → shown segment) may be shared per request.
  async function displayRel(rel, cache = new Map()) {
    const segs = normRel(rel).split("/").filter(Boolean);
    const out = [];
    let cur = "";
    for (const s of segs) {
      cur = cur ? `${cur}/${s}` : s;
      if (!cache.has(cur)) {
        const real = mc.isCodeName(s) ? await realNameOf(path.join(mediaDir, ...cur.split("/"))) : null;
        cache.set(cur, real || s);
      }
      out.push(cache.get(cur));
    }
    return out.join("/");
  }

  return { realNameOf, hideTree, revealTree, renameHidden, displayRel, isHiddenDir };
}

module.exports = { DIRNAME_FILE, normRel, rewriteRel, rewriteRelUnder, rewriteMediaorder, sealDirName, isHiddenDir, listDirsDeepestFirst, uniqueDirName, createDirNames };
