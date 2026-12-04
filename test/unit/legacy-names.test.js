"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const ln = require("../../scan-videos/legacy-names");

async function tmp() { return fs.mkdtemp(path.join(os.tmpdir(), "schlorp-legacy-")); }

test("legacyNameOf maps new names to the old ones", () => {
  assert.equal(ln.legacyNameOf(".schlorp-auth.json"), ".xdl-auth.json");
  assert.equal(ln.legacyNameOf("My Stack.schlorpstack"), "My Stack.xdlstack");
  assert.equal(ln.legacyNameOf("a.mp4"), null);
});

test("adoptLegacyFileSync renames the old file once", async () => {
  const dir = await tmp();
  await fs.writeFile(path.join(dir, ".xdl-auth.json"), "{\"a\":1}");
  const p = ln.adoptLegacyFileSync(dir, ".schlorp-auth.json");
  assert.equal(p, path.join(dir, ".schlorp-auth.json"));
  assert.equal(await fs.readFile(p, "utf8"), "{\"a\":1}");
  await assert.rejects(fs.stat(path.join(dir, ".xdl-auth.json")));
});

test("adoptLegacyFile never overwrites an existing new file", async () => {
  const dir = await tmp();
  await fs.writeFile(path.join(dir, ".xdl-vault.json"), "old");
  await fs.writeFile(path.join(dir, ".schlorp-vault.json"), "new");
  const p = await ln.adoptLegacyFile(dir, ".schlorp-vault.json");
  assert.equal(await fs.readFile(p, "utf8"), "new");
  assert.equal(await fs.readFile(path.join(dir, ".xdl-vault.json"), "utf8"), "old");
});

test("adoptLegacyFile with nothing on disk returns the new path", async () => {
  const dir = await tmp();
  assert.equal(await ln.adoptLegacyFile(dir, ".schlorp-vault.json"), path.join(dir, ".schlorp-vault.json"));
});

test("adoptLegacyStackFile renames .xdlstack to .schlorpstack", async () => {
  const dir = await tmp();
  await fs.writeFile(path.join(dir, "S.xdlstack"), "{}");
  assert.equal(await ln.adoptLegacyStackFile(dir, "S.xdlstack"), "S.schlorpstack");
  await fs.stat(path.join(dir, "S.schlorpstack"));
  assert.equal(await ln.adoptLegacyStackFile(dir, "S.schlorpstack"), "S.schlorpstack");
  // Both exist → the old one is left alone.
  await fs.writeFile(path.join(dir, "S.xdlstack"), "{}");
  assert.equal(await ln.adoptLegacyStackFile(dir, "S.xdlstack"), "S.xdlstack");
});

test("STACK_FILE_RE and isHiddenMetaName accept both names", () => {
  assert.ok(ln.STACK_FILE_RE.test("a.schlorpstack") && ln.STACK_FILE_RE.test("a.xdlstack"));
  assert.ok(!ln.STACK_FILE_RE.test("a.mp4"));
  assert.ok(ln.isHiddenMetaName(".schlorp-vault.json") && ln.isHiddenMetaName(".xdl-vault.json"));
  assert.ok(!ln.isHiddenMetaName("vault.json"));
});
