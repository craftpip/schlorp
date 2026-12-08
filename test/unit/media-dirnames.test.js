const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const path = require("path");

const mc = require("../../scan-videos/media-crypto");
const dn = require("../../scan-videos/media-dirnames");
const { withTempDir } = require("../helpers/temp-state");

const FAST = { N: 1 << 10, r: 8, p: 1 };
let keys;
test.before(async () => {
  keys = await mc.createVault("copper lantern mosaic river", FAST);
});

// Minimal stand-in for the media vault: seals with the public key, reads
// names with the private key unless `locked`.
function fakeVault(state = { locked: false }) {
  return {
    async encryptKey() { return keys.publicKey; },
    async fileName(full) {
      if (state.locked) return null;
      const h = await mc.readFileHeader(full);
      return h ? mc.decryptFileName(h, keys.privateKey) : null;
    },
  };
}

test("rewriteRel moves a folder and everything under it, nothing else", () => {
  assert.equal(dn.rewriteRel("a/b", "a/b", "a/X"), "a/X");
  assert.equal(dn.rewriteRel("a/b/c.jpg", "a/b", "a/X"), "a/X/c.jpg");
  assert.equal(dn.rewriteRel("a/bc/d.jpg", "a/b", "a/X"), null);
  assert.equal(dn.rewriteRel("a", "a/b", "a/X"), null);
  assert.equal(dn.rewriteRel("/a/b/", "a/b", "a/X"), "a/X");
});

test("rewriteRelUnder rewrites keys relative to a flat-view base", () => {
  assert.equal(dn.rewriteRelUnder("b/c.jpg", "a", "a/b", "a/X"), "X/c.jpg");
  assert.equal(dn.rewriteRelUnder("a/b/c.jpg", "", "a/b", "a/X"), "a/X/c.jpg");
  assert.equal(dn.rewriteRelUnder("b/c.jpg", "z", "a/b", "a/X"), null);
});

test("rewriteMediaorder moves scope keys, flat keys and moved slots", () => {
  const scopes = { "folder:a/b": ["c.jpg"], "folder:a/b/d": ["e.jpg"], "flat:a": ["b/c.jpg", "z.jpg"], "flat:": ["a/b/c.jpg"], "folder:a/bc": ["x.jpg"] };
  const slots = { "flat:a": { "b/c.jpg": 3 }, "folder:a/b": { "c.jpg": 1 } };
  assert.equal(dn.rewriteMediaorder(scopes, slots, "a/b", "a/X"), true);
  assert.deepEqual(scopes, { "folder:a/X": ["c.jpg"], "folder:a/X/d": ["e.jpg"], "flat:a": ["X/c.jpg", "z.jpg"], "flat:": ["a/X/c.jpg"], "folder:a/bc": ["x.jpg"] });
  assert.deepEqual(slots, { "flat:a": { "X/c.jpg": 3 }, "folder:a/X": { "c.jpg": 1 } });
  assert.equal(dn.rewriteMediaorder({ "folder:q": ["r"] }, {}, "a/b", "a/X"), false);
});

test("hideTree gives every folder a code name, revealTree restores the real names", async () => {
  await withTempDir(async (media) => {
    await fs.mkdir(path.join(media, "studies", "yes", "deep"), { recursive: true });
    await fs.writeFile(path.join(media, "studies", "yes", "deep", "x.jpg"), "x");
    await fs.mkdir(path.join(media, "studies", ".hidden-dot"), { recursive: true });
    const renamed = [];
    const names = dn.createDirNames({ mediaDir: media, vault: fakeVault(), onRenamed: async (a, b) => renamed.push([a, b]) });

    const moves = await names.hideTree(path.join(media, "studies"));
    assert.equal(moves.length, 3);
    assert.deepEqual(renamed, moves.map((m) => [m.from, m.to]));
    const top = (await fs.readdir(media)).filter((n) => !n.startsWith("."));
    assert.equal(top.length, 1);
    assert.ok(mc.isCodeName(top[0]), `top folder is a code: ${top[0]}`);
    const topDir = path.join(media, top[0]);
    assert.equal(await names.realNameOf(topDir), "studies");
    const inner = (await fs.readdir(topDir)).filter((n) => !n.startsWith("."));
    assert.equal(inner.length, 1);
    assert.ok(mc.isCodeName(inner[0]));
    // the dot-folder was left alone, the file inside kept its name
    assert.ok((await fs.readdir(topDir)).includes(".hidden-dot"));
    const deepCode = (await fs.readdir(path.join(topDir, inner[0]))).find((n) => !n.startsWith("."));
    assert.deepEqual(await fs.readdir(path.join(topDir, inner[0], deepCode)).then((l) => l.filter((n) => !n.startsWith("."))), ["x.jpg"]);
    assert.equal(await names.displayRel(`${top[0]}/${inner[0]}/${deepCode}/x.jpg`), "studies/yes/deep/x.jpg");

    // hiding again is a no-op
    assert.deepEqual(await names.hideTree(topDir), []);

    const back = await names.revealTree(topDir);
    assert.equal(back.length, 3);
    assert.ok(await fs.stat(path.join(media, "studies", "yes", "deep", "x.jpg")));
    assert.equal(await dn.isHiddenDir(path.join(media, "studies")), false);
    assert.equal((await fs.readdir(path.join(media, "studies"))).includes(dn.DIRNAME_FILE), false);
  });
});

test("revealTree refuses while the vault is locked and changes nothing", async () => {
  await withTempDir(async (media) => {
    await fs.mkdir(path.join(media, "trip"), { recursive: true });
    const state = { locked: false };
    const names = dn.createDirNames({ mediaDir: media, vault: fakeVault(state) });
    const [m] = await names.hideTree(path.join(media, "trip"));
    state.locked = true;
    assert.equal(await names.displayRel(m.to), m.to);
    await assert.rejects(names.revealTree(path.join(media, m.to)), (e) => e.status === 423);
    assert.ok(await dn.isHiddenDir(path.join(media, m.to)));
  });
});

test("revealTree picks a free name when the real one is taken; renameHidden changes only the sealed name", async () => {
  await withTempDir(async (media) => {
    await fs.mkdir(path.join(media, "trip"));
    const names = dn.createDirNames({ mediaDir: media, vault: fakeVault() });
    const [m] = await names.hideTree(path.join(media, "trip"));
    await fs.mkdir(path.join(media, "trip"));
    await names.renameHidden(path.join(media, m.to), "holiday");
    assert.ok(await fs.stat(path.join(media, m.to)), "code stays");
    assert.equal(await names.realNameOf(path.join(media, m.to)), "holiday");
    await fs.mkdir(path.join(media, "holiday"));
    const [back] = await names.revealTree(path.join(media, m.to));
    assert.equal(back.to, "holiday (1)");
  });
});

test("the media root itself is never renamed", async () => {
  await withTempDir(async (media) => {
    await fs.mkdir(path.join(media, "a"));
    const names = dn.createDirNames({ mediaDir: media, vault: fakeVault() });
    const moves = await names.hideTree(media);
    assert.equal(moves.length, 1);
    assert.equal(moves[0].from, "a");
    assert.ok(await fs.stat(media));
  });
});
