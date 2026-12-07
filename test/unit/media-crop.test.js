const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");

const { createCropStore, normRect, isFullRect } = require("../../scan-videos/media-crop");

async function freshStore() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "schlorp-crop-"));
  const file = path.join(dir, ".mediacrop.json");
  return { file, store: createCropStore({ file }), cleanup: () => fs.rm(dir, { recursive: true, force: true }) };
}
const R = { x: 0.1, y: 0.2, w: 0.5, h: 0.4 };

test("normRect clamps into the image and rejects junk", () => {
  assert.deepEqual(normRect({ x: 0.1, y: 0.2, w: 0.5, h: 0.4 }), R);
  assert.deepEqual(normRect({ x: 0.8, y: -1, w: 0.5, h: 2 }), { x: 0.8, y: 0, w: 0.2, h: 1 });
  assert.equal(normRect({ x: 0, y: 0, w: 0, h: 1 }), null);
  assert.equal(normRect({ x: 0, y: 0, w: "a", h: 1 }), null);
  assert.equal(normRect({ x: 0.999, y: 0, w: 0.5, h: 1 }), null, "too thin after clamping");
  assert.equal(normRect(null), null);
  assert.equal(isFullRect({ x: 0, y: 0, w: 1, h: 1 }), true);
  assert.equal(isFullRect(R), false);
});

test("set stores a crop, replaces it, and clear goes back to the original", async () => {
  const { file, store, cleanup } = await freshStore();
  try {
    assert.deepEqual(await store.set("f/a.jpg", R), R);
    assert.deepEqual(await store.get("f/a.jpg"), R);
    assert.deepEqual(JSON.parse(await fs.readFile(file, "utf8")).crops, { "f/a.jpg": R });
    const R2 = { x: 0, y: 0, w: 0.25, h: 0.25 };
    await store.set("f/a.jpg", R2); // crop again
    assert.deepEqual(await store.get("f/a.jpg"), R2);
    assert.equal(await store.clear("f/a.jpg"), true);
    assert.equal(await store.get("f/a.jpg"), null);
    assert.equal(await store.clear("f/a.jpg"), false);
    // A fresh store reads the same file.
    await store.set("f/b.jpg", R);
    assert.deepEqual(await createCropStore({ file }).all(), { "f/b.jpg": R });
  } finally { await cleanup(); }
});

test("a whole-image rect means no crop; bad input throws", async () => {
  const { store, cleanup } = await freshStore();
  try {
    await store.set("a.jpg", R);
    assert.equal(await store.set("a.jpg", { x: 0, y: 0, w: 1, h: 1 }), null);
    assert.equal(await store.get("a.jpg"), null);
    await assert.rejects(() => store.set("a.jpg", { x: 0, y: 0, w: -1, h: 1 }), /invalid crop/);
    await assert.rejects(() => store.set("../a.jpg", R), /file required/);
  } finally { await cleanup(); }
});

test("crops follow renames, folder moves and deletes", async () => {
  const { store, cleanup } = await freshStore();
  try {
    await store.set("f/a.jpg", R);
    await store.set("f/sub/b.jpg", R);
    await store.set("g/c.jpg", R);
    assert.equal(await store.rename("f/a.jpg", "f/k7q2m9x4c8v1b3n6"), true);
    assert.deepEqual(await store.get("f/k7q2m9x4c8v1b3n6"), R);
    assert.equal(await store.rename("f/missing.jpg", "f/x.jpg"), false);
    await store.renamePrefix("f", "h");
    assert.deepEqual(Object.keys(await store.all()).sort(), ["g/c.jpg", "h/k7q2m9x4c8v1b3n6", "h/sub/b.jpg"]);
    await store.forget("g/c.jpg");
    await store.forget("h", { prefix: true });
    assert.deepEqual(await store.all(), {});
  } finally { await cleanup(); }
});
