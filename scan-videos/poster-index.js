"use strict";
// Video → poster pairing for folders of hidden-name (encrypted) files.
// Locked files and their posters carry unrelated code names, so pairing needs
// the real name stored inside every file of the folder — thousands of header
// reads on a big folder (~50 s cold on a spinning disk). Built once per folder
// in the background, kept in memory while the folder is unchanged (directory
// mtime) and dropped on vault lock. Holds disk names only (code → code).
const path = require("path");
const { posterIndexOf, posterStemOf } = require("./media-move");

async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

// Pure: disk name of each non-poster file → disk name of its poster.
function pairPosters(diskNames, shownNames) {
  const byStem = posterIndexOf(diskNames, shownNames);
  const pairs = new Map();
  for (let i = 0; i < diskNames.length; i++) {
    const shown = shownNames[i];
    if (!shown || /-poster\.[^.]+$/i.test(shown)) continue;
    const poster = byStem.get(posterStemOf(shown).toLowerCase());
    if (poster && poster !== diskNames[i]) pairs.set(diskNames[i], poster);
  }
  return pairs;
}

// fs: { readdir(dir) → names, dirMtime(dir) → ms|null }; shownNameOf(full)
// → real name (encrypted files, vault unlocked) or the disk name.
function createPosterIndex({ readdir, dirMtime, shownNameOf, concurrency = 16, onBuilt = null }) {
  const entries = new Map(); // dir → { mtimeMs, pairs }
  const building = new Map(); // dir → Promise
  let gen = 0;
  let chain = Promise.resolve(); // one folder at a time: big folders saturate the disk

  function build(dir) {
    if (building.has(dir)) return building.get(dir);
    const myGen = gen;
    const task = chain.then(async () => {
      const t0 = Date.now();
      const mtimeMs = await dirMtime(dir);
      const names = await readdir(dir);
      const shown = await mapLimit(names, concurrency, (n) => shownNameOf(path.join(dir, n)).catch(() => null));
      if (myGen !== gen) return;
      const pairs = pairPosters(names, shown);
      entries.set(dir, { mtimeMs, pairs });
      if (onBuilt) onBuilt(dir, pairs.size, names.length, Date.now() - t0);
    }).catch(() => {}).finally(() => { if (building.get(dir) === task) building.delete(dir); });
    chain = task;
    building.set(dir, task);
    return task;
  }

  // Pairs for `dir` if built (possibly stale: a rebuild starts in the
  // background), else null after starting a build.
  async function peek(dir) {
    const hit = entries.get(dir);
    if (!hit) { build(dir); return null; }
    const m = await dirMtime(dir);
    if (m !== hit.mtimeMs) build(dir);
    return hit.pairs;
  }

  // Like peek, but waits up to `ms` for a missing folder to finish building.
  async function get(dir, ms) {
    const now = await peek(dir);
    if (now || !(ms > 0)) return now;
    let timer;
    await Promise.race([building.get(dir), new Promise((r) => { timer = setTimeout(r, ms); })]);
    clearTimeout(timer);
    const hit = entries.get(dir);
    return hit ? hit.pairs : null;
  }

  function warm(dirs) {
    for (const d of dirs) if (!entries.has(d)) build(d);
  }

  function clear() {
    gen += 1;
    entries.clear();
  }

  return { get, peek, warm, clear, building: (dir) => building.has(dir) };
}

module.exports = { createPosterIndex, pairPosters };
