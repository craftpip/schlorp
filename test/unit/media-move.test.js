const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");

const {
  sanitizeMoveKey,
  isInsideMedia,
  mediaRelOf,
  resolveMoveSource,
  posterStemOf,
  findCompanionPosters,
  splitStacksByCoverage,
  stashMovedSlot,
  takeMovedSlot,
} = require("../../scan-videos/media-move");
const { withTempDir } = require("../helpers/temp-state");

// Mirror of the POST /api/media/move per-file decision chain in api-server.js:
// resolve -> validate -> same-folder skip -> collision skip -> rename.
async function moveOneFile(mediaDir, key, targetDir) {
  const src = resolveMoveSource(key, mediaDir);
  if (!isInsideMedia(src, mediaDir)) return { moved: false, error: "invalid path" };
  const stat = await fs.stat(src).catch(() => null);
  if (!stat || stat.isDirectory()) return { moved: false, error: "not found" };
  const base = path.basename(src);
  const dest = path.join(targetDir, base);
  if (src === dest) return { moved: false, error: "same folder" };
  if (await fs.stat(dest).catch(() => null)) return { moved: false, error: "target exists" };
  await fs.mkdir(targetDir, { recursive: true });
  await fs.rename(src, dest);
  return { moved: true, newRel: mediaRelOf(dest, mediaDir) };
}

test("sanitizeMoveKey: bare name resolves against folder", () => {
  assert.equal(sanitizeMoveKey("a.mp4", "current/view"), "current/view/a.mp4");
  assert.equal(sanitizeMoveKey("a.mp4", ""), "a.mp4");
  assert.equal(sanitizeMoveKey("  a.mp4  ", "f"), "f/a.mp4");
});

test("sanitizeMoveKey: slash-carrying key (flat view) used as-is", () => {
  assert.equal(sanitizeMoveKey("sub/a.mp4", "other"), "sub/a.mp4");
  assert.equal(sanitizeMoveKey("a/b/c.gif", ""), "a/b/c.gif");
});

test("sanitizeMoveKey: rejects traversal, absolute, backslash, dots", () => {
  assert.equal(sanitizeMoveKey("../a.mp4", "f"), null);
  assert.equal(sanitizeMoveKey("sub/../../a.mp4", ""), null);
  assert.equal(sanitizeMoveKey("/abs/a.mp4", ""), null);
  assert.equal(sanitizeMoveKey("a\\b.mp4", ""), null);
  assert.equal(sanitizeMoveKey(".", "f"), null);
  assert.equal(sanitizeMoveKey("..", "f"), null);
  assert.equal(sanitizeMoveKey("", "f"), null);
  assert.equal(sanitizeMoveKey("sub/", ""), null);
  assert.equal(sanitizeMoveKey("a.mp4", "../evil"), null);
});

test("sanitizeMoveKey: rejects overlong basenames", () => {
  assert.equal(sanitizeMoveKey(`${"x".repeat(201)}.mp4`, ""), null);
  assert.equal(sanitizeMoveKey(`${"x".repeat(196)}.mp4`, ""), `${"x".repeat(196)}.mp4`);
});

test("isInsideMedia: accepts inner files, rejects escapes and the dir itself", async () => {
  await withTempDir(async (dir) => {
    const mediaDir = path.join(dir, "media");
    await fs.mkdir(path.join(mediaDir, "sub"), { recursive: true });
    assert.equal(isInsideMedia(path.join(mediaDir, "sub", "a.mp4"), mediaDir), true);
    assert.equal(isInsideMedia(mediaDir, mediaDir), false);
    assert.equal(isInsideMedia(path.join(dir, "other.mp4"), mediaDir), false);
    assert.equal(isInsideMedia(path.resolve(mediaDir, "../evil.mp4"), mediaDir), false);
  });
});

test("move: file lands in target, source gone", async () => {
  await withTempDir(async (dir) => {
    const mediaDir = path.join(dir, "media");
    await fs.mkdir(path.join(mediaDir, "src"), { recursive: true });
    await fs.mkdir(path.join(mediaDir, "dst"), { recursive: true });
    await fs.writeFile(path.join(mediaDir, "src", "a.mp4"), "data");
    const key = sanitizeMoveKey("a.mp4", "src");
    const r = await moveOneFile(mediaDir, key, path.join(mediaDir, "dst"));
    assert.equal(r.moved, true);
    assert.equal(r.newRel, "dst/a.mp4");
    assert.equal(await fs.stat(path.join(mediaDir, "dst", "a.mp4")).then(() => true), true);
    assert.equal(await fs.stat(path.join(mediaDir, "src", "a.mp4")).catch(() => null), null);
  });
});

test("move: same folder is skipped", async () => {
  await withTempDir(async (dir) => {
    const mediaDir = path.join(dir, "media");
    await fs.mkdir(path.join(mediaDir, "src"), { recursive: true });
    await fs.writeFile(path.join(mediaDir, "src", "a.mp4"), "data");
    const key = sanitizeMoveKey("a.mp4", "src");
    const r = await moveOneFile(mediaDir, key, path.join(mediaDir, "src"));
    assert.deepEqual(r, { moved: false, error: "same folder" });
    assert.equal(await fs.stat(path.join(mediaDir, "src", "a.mp4")).then(() => true), true);
  });
});

test("move: collision is skipped without overwrite", async () => {
  await withTempDir(async (dir) => {
    const mediaDir = path.join(dir, "media");
    await fs.mkdir(path.join(mediaDir, "src"), { recursive: true });
    await fs.mkdir(path.join(mediaDir, "dst"), { recursive: true });
    await fs.writeFile(path.join(mediaDir, "src", "a.mp4"), "new");
    await fs.writeFile(path.join(mediaDir, "dst", "a.mp4"), "existing");
    const key = sanitizeMoveKey("a.mp4", "src");
    const r = await moveOneFile(mediaDir, key, path.join(mediaDir, "dst"));
    assert.deepEqual(r, { moved: false, error: "target exists" });
    assert.equal(String(await fs.readFile(path.join(mediaDir, "dst", "a.mp4"))), "existing");
    assert.equal(String(await fs.readFile(path.join(mediaDir, "src", "a.mp4"))), "new");
  });
});

test("move: missing source and directories report not found", async () => {
  await withTempDir(async (dir) => {
    const mediaDir = path.join(dir, "media");
    await fs.mkdir(path.join(mediaDir, "src"), { recursive: true });
    await fs.mkdir(path.join(mediaDir, "dst"), { recursive: true });
    await fs.mkdir(path.join(mediaDir, "src", "asub"), { recursive: true });
    const missing = await moveOneFile(mediaDir, "src/nope.mp4", path.join(mediaDir, "dst"));
    assert.deepEqual(missing, { moved: false, error: "not found" });
    const dirKey = await moveOneFile(mediaDir, "src/asub", path.join(mediaDir, "dst"));
    assert.deepEqual(dirKey, { moved: false, error: "not found" });
  });
});

test("splitStacksByCoverage: partial selection reports removed members", () => {
  const stacks = [{ id: "s.schlorpstack", name: "s", items: ["a.mp4", "b.mp4", "c.mp4"] }];
  const r = splitStacksByCoverage(stacks, ["a.mp4"]);
  assert.deepEqual(r.full, []);
  assert.deepEqual(r.partialBases, ["a.mp4"]);
});

test("splitStacksByCoverage: full selection moves the stack silently", () => {
  const stacks = [{ id: "s.schlorpstack", name: "s", items: ["a.mp4", "b.mp4"] }];
  const r = splitStacksByCoverage(stacks, ["a.mp4", "b.mp4"]);
  assert.deepEqual(r.full, stacks);
  assert.deepEqual(r.partialBases, []);
});

test("splitStacksByCoverage: mixed full + partial stacks", () => {
  const stacks = [
    { id: "full.schlorpstack", name: "full", items: ["a.mp4", "b.mp4"] },
    { id: "part.schlorpstack", name: "part", items: ["b.mp4", "c.mp4", "d.mp4"] },
  ];
  const r = splitStacksByCoverage(stacks, ["a.mp4", "b.mp4"]);
  assert.equal(r.full.length, 1);
  assert.equal(r.full[0].id, "full.schlorpstack");
  // b.mp4 travels with its full stack but still leaves the partial one.
  assert.deepEqual(r.partialBases, ["b.mp4"]);
});

test("splitStacksByCoverage: untouched and empty stacks ignored", () => {
  const stacks = [
    { id: "a.schlorpstack", name: "a", items: ["x.mp4", "y.mp4"] },
    { id: "e.schlorpstack", name: "e", items: [] },
  ];
  const r = splitStacksByCoverage(stacks, ["q.mp4"]);
  assert.deepEqual(r.full, []);
  assert.deepEqual(r.partialBases, []);
});

test("posterStemOf / findCompanionPosters: picks up <stem>-poster images only", () => {
  assert.equal(posterStemOf("a.mp4"), "a");
  assert.equal(posterStemOf("my.clip.mov"), "my.clip");
  assert.equal(posterStemOf("noext"), "noext");
  const entries = ["a.mp4", "a-poster.jpg", "a-poster.png", "a-poster.mp4", "a-poster-xl.jpg", "b-poster.jpg", "notes.txt", "A-Poster.WEBP"];
  assert.deepEqual(findCompanionPosters(entries, "a.mp4"), ["a-poster.jpg", "a-poster.png", "A-Poster.WEBP"]);
  assert.deepEqual(findCompanionPosters(entries, "b.mp4"), ["b-poster.jpg"]);
  assert.deepEqual(findCompanionPosters(entries, "missing.mp4"), []);
  assert.deepEqual(findCompanionPosters(entries, "a-poster.jpg"), []);
});

test("move: companion poster travels with the file, others untouched", async () => {
  await withTempDir(async (dir) => {
    const mediaDir = path.join(dir, "media");
    await fs.mkdir(path.join(mediaDir, "src"), { recursive: true });
    await fs.mkdir(path.join(mediaDir, "dst"), { recursive: true });
    await fs.writeFile(path.join(mediaDir, "src", "a.mp4"), "v");
    await fs.writeFile(path.join(mediaDir, "src", "a-poster.jpg"), "p");
    await fs.writeFile(path.join(mediaDir, "src", "b.mp4"), "v2");
    await fs.writeFile(path.join(mediaDir, "src", "b-poster.jpg"), "p2");
    const r = await moveOneFile(mediaDir, "src/a.mp4", path.join(mediaDir, "dst"));
    assert.equal(r.moved, true);
    // Endpoint poster step, mirrored: discover in source dir, rename alongside.
    const posters = findCompanionPosters(await fs.readdir(path.join(mediaDir, "src")), "a.mp4");
    assert.deepEqual(posters, ["a-poster.jpg"]);
    for (const poster of posters) {
      await fs.rename(path.join(mediaDir, "src", poster), path.join(mediaDir, "dst", poster));
    }
    assert.equal(await fs.stat(path.join(mediaDir, "dst", "a-poster.jpg")).then(() => true), true);
    assert.equal(await fs.stat(path.join(mediaDir, "src", "a-poster.jpg")).catch(() => null), null);
    assert.equal(String(await fs.readFile(path.join(mediaDir, "src", "b.mp4"))), "v2");
    assert.equal(String(await fs.readFile(path.join(mediaDir, "src", "b-poster.jpg"))), "p2");
  });
});

test("move: poster collision leaves the source poster in place", async () => {  await withTempDir(async (dir) => {
    const mediaDir = path.join(dir, "media");
    await fs.mkdir(path.join(mediaDir, "src"), { recursive: true });
    await fs.mkdir(path.join(mediaDir, "dst"), { recursive: true });
    await fs.writeFile(path.join(mediaDir, "src", "a.mp4"), "v");
    await fs.writeFile(path.join(mediaDir, "src", "a-poster.jpg"), "new-poster");
    await fs.writeFile(path.join(mediaDir, "dst", "a-poster.jpg"), "existing-poster");
    const posters = findCompanionPosters(await fs.readdir(path.join(mediaDir, "src")), "a.mp4");
    assert.deepEqual(posters, ["a-poster.jpg"]);
    const destExists = await fs.stat(path.join(mediaDir, "dst", "a-poster.jpg")).catch(() => null);
    assert.ok(destExists, "collision detected — poster must not be overwritten");
    assert.equal(String(await fs.readFile(path.join(mediaDir, "dst", "a-poster.jpg"))), "existing-poster");
    assert.equal(String(await fs.readFile(path.join(mediaDir, "src", "a-poster.jpg"))), "new-poster");
  });
});

test("moved slots: stash + take round-trips the remembered index", () => {
  const slots = {};
  stashMovedSlot(slots, "folder:a", "x.mp4", 0);
  assert.equal(takeMovedSlot(slots, "folder:a", "x.mp4"), 0);
  assert.equal(takeMovedSlot(slots, "folder:a", "x.mp4"), null);
  assert.deepEqual(slots, {});
});

test("moved slots: take consumes only the requested key", () => {
  const slots = {};
  stashMovedSlot(slots, "folder:a", "x.mp4", 2);
  stashMovedSlot(slots, "folder:a", "y.mp4", 5);
  assert.equal(takeMovedSlot(slots, "folder:a", "x.mp4"), 2);
  assert.equal(takeMovedSlot(slots, "folder:a", "y.mp4"), 5);
  assert.deepEqual(slots, {});
});

test("moved slots: miss and invalid input yield null, never throw", () => {
  assert.equal(takeMovedSlot({}, "folder:a", "x.mp4"), null);
  assert.equal(takeMovedSlot(null, "folder:a", "x.mp4"), null);
  assert.equal(takeMovedSlot({}, "", "x.mp4"), null);
  const slots = {};
  stashMovedSlot(slots, "folder:a", "x.mp4", -1);
  stashMovedSlot(slots, "folder:a", "y.mp4", NaN);
  stashMovedSlot(null, "folder:a", "z.mp4", 1);
  assert.equal(takeMovedSlot(slots, "folder:a", "x.mp4"), null);
  assert.deepEqual(slots, {});
});

test("moved slots: per-scope cap bounds growth", () => {
  const slots = {};
  for (let i = 0; i < 600; i++) stashMovedSlot(slots, "folder:a", `f${i}.mp4`, i);
  assert.ok(Object.keys(slots["folder:a"]).length <= 500);
  // newest entries survive the eviction of oldest-first keys
  assert.equal(takeMovedSlot(slots, "folder:a", "f599.mp4"), 599);
});

test("posterIndexOf: pairs by the shown name, ignores unknown names and non-posters", () => {
  const { posterIndexOf } = require("../../scan-videos/media-move");
  const idx = posterIndexOf(
    ["b-poster.png", "a-poster.jpg", "k7q2m9x4c8v2b3n6", "z8q2m9x4c8v2b3n6", "clip.mp4", "Clip-poster.webp"],
    ["b-poster.png", "a-poster.jpg", "Trip-poster.jpg", null, "clip.mp4", "Clip-poster.webp"]
  );
  assert.equal(idx.get("trip"), "k7q2m9x4c8v2b3n6");
  assert.equal(idx.get("a"), "a-poster.jpg");
  assert.equal(idx.get("clip"), "Clip-poster.webp");
  assert.equal(idx.has("clip.mp4"), false);
  assert.equal(idx.size, 4);
});

test("posterIndexOf: when two posters share a stem, the first in sorted order wins", () => {
  const { posterIndexOf } = require("../../scan-videos/media-move");
  const names = ["x-poster.png", "x-poster.jpg"];
  assert.equal(posterIndexOf(names, names).get("x"), "x-poster.jpg");
});

test("pairPosters: maps each file's disk name to its poster's disk name", () => {
  const { pairPosters } = require("../../scan-videos/poster-index");
  const pairs = pairPosters(
    ["aaaa1111bbbb2222", "cccc3333dddd4444", "eeee5555ffff6666", "plain.mp4", "plain-poster.jpg", "gggg7777hhhh8888"],
    ["Trip.mp4", "Trip-poster.jpg", "Lonely.mp4", "plain.mp4", "plain-poster.jpg", null]
  );
  assert.equal(pairs.get("aaaa1111bbbb2222"), "cccc3333dddd4444");
  assert.equal(pairs.get("plain.mp4"), "plain-poster.jpg");
  assert.equal(pairs.has("eeee5555ffff6666"), false);
  assert.equal(pairs.has("cccc3333dddd4444"), false, "posters are not paired with themselves");
  assert.equal(pairs.size, 2);
});

test("createPosterIndex: builds once, reuses until the folder changes, clear() drops it", async () => {
  const { createPosterIndex } = require("../../scan-videos/poster-index");
  let mtime = 1;
  let reads = 0;
  const files = { "/m/a": ["v1", "p1"] };
  const real = { "/m/a/v1": "X.mp4", "/m/a/p1": "X-poster.jpg", "/m/a/v2": "Y.mp4", "/m/a/p2": "Y-poster.png" };
  const idx = createPosterIndex({
    readdir: async (d) => { reads++; return files[d] || []; },
    dirMtime: async () => mtime,
    shownNameOf: async (f) => real[f] || null,
  });
  assert.equal(await idx.peek("/m/a"), null, "first call starts a build and returns nothing");
  let pairs = await idx.get("/m/a", 1000);
  assert.equal(pairs.get("v1"), "p1");
  await idx.get("/m/a", 1000);
  assert.equal(reads, 1, "unchanged folder is not read again");
  // Folder changes: stale pairs are served while a rebuild runs.
  files["/m/a"] = ["v1", "p1", "v2", "p2"];
  mtime = 2;
  pairs = await idx.peek("/m/a");
  assert.equal(pairs.get("v2"), undefined);
  await new Promise((r) => setTimeout(r, 10));
  pairs = await idx.peek("/m/a");
  assert.equal(pairs.get("v2"), "p2");
  idx.clear();
  assert.equal(await idx.peek("/m/a"), null, "cleared on vault lock");
});

test("createPosterIndex: get() gives up after the wait and reports nothing yet", async () => {
  const { createPosterIndex } = require("../../scan-videos/poster-index");
  let release;
  const idx = createPosterIndex({
    readdir: () => new Promise((r) => { release = () => r(["v", "p"]); }),
    dirMtime: async () => 1,
    shownNameOf: async (f) => (f.endsWith("/v") ? "A.mp4" : "A-poster.jpg"),
  });
  assert.equal(await idx.get("/slow", 20), null);
  release();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal((await idx.get("/slow", 0)).get("v"), "p");
});
