"use strict";
// The project used to be called "xdl". Data files written under that name
// (auth hashes, vault key copies on every drive, stack files in every folder)
// are adopted here: renamed to the schlorp name the first time they are seen.
// If the rename fails (read-only drive), the old file is still used as-is.
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");

const LEGACY_PREFIX = ".xdl-";
const NEW_PREFIX = ".schlorp-";
const STACK_EXT = ".schlorpstack";
const LEGACY_STACK_EXT = ".xdlstack";
// Matches stack files under either name (unmigrated drives can show up later).
const STACK_FILE_RE = /\.(schlorpstack|xdlstack)$/i;

function legacyNameOf(name) {
  const n = String(name || "");
  if (n.startsWith(NEW_PREFIX)) return LEGACY_PREFIX + n.slice(NEW_PREFIX.length);
  if (n.toLowerCase().endsWith(STACK_EXT)) return n.slice(0, -STACK_EXT.length) + LEGACY_STACK_EXT;
  return null;
}

// Returns the path to use for `dir/name`, renaming the old-named file first.
function adoptLegacyFileSync(dir, name) {
  const target = path.join(dir, name);
  const old = legacyNameOf(name);
  if (!old) return target;
  const oldPath = path.join(dir, old);
  if (fs.existsSync(target) || !fs.existsSync(oldPath)) return target;
  try {
    fs.renameSync(oldPath, target);
    console.log(`[rename] ${oldPath} -> ${name}`);
    return target;
  } catch (e) {
    console.error(`[rename] could not rename ${oldPath}: ${e.message}`);
    return oldPath;
  }
}

async function exists(p) {
  try { await fsp.lstat(p); return true; } catch { return false; }
}

async function adoptLegacyFile(dir, name) {
  const target = path.join(dir, name);
  const old = legacyNameOf(name);
  if (!old) return target;
  const oldPath = path.join(dir, old);
  if ((await exists(target)) || !(await exists(oldPath))) return target;
  try {
    await fsp.rename(oldPath, target);
    console.log(`[rename] ${oldPath} -> ${name}`);
    return target;
  } catch (e) {
    console.error(`[rename] could not rename ${oldPath}: ${e.message}`);
    return oldPath;
  }
}

// Stack file `name` found in `dir`: returns its current file name, renaming
// an old `.xdlstack` file to `.schlorpstack` first (kept if the target exists
// or the rename fails).
async function adoptLegacyStackFile(dir, name) {
  if (!name.toLowerCase().endsWith(LEGACY_STACK_EXT)) return name;
  const next = name.slice(0, -LEGACY_STACK_EXT.length) + STACK_EXT;
  const target = path.join(dir, next);
  if (await exists(target)) return name;
  try {
    await fsp.rename(path.join(dir, name), target);
    return next;
  } catch (e) {
    console.error(`[rename] could not rename stack ${path.join(dir, name)}: ${e.message}`);
    return name;
  }
}

// Server bookkeeping files inside media/ that are never listed or served:
// the vault copy and a hidden folder's sealed real name (media-dirnames.js).
function isHiddenMetaName(name) {
  return /^\.(schlorp|xdl)-vault\.json$/.test(String(name || "")) || String(name || "") === ".schlorp-dirname";
}

module.exports = {
  STACK_EXT,
  STACK_FILE_RE,
  legacyNameOf,
  adoptLegacyFileSync,
  adoptLegacyFile,
  adoptLegacyStackFile,
  isHiddenMetaName,
};
