import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { prepareStandalone } from "../../scripts/prepare-standalone.mjs";

test("standalone preparation copies static and public assets beside the generated server", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "zawada-standalone-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, ".next", "standalone"), { recursive: true });
  await mkdir(path.join(root, ".next", "static", "chunks"), { recursive: true });
  await mkdir(path.join(root, "public"), { recursive: true });
  await writeFile(path.join(root, ".next", "standalone", "server.js"), "/* fixture */");
  await writeFile(path.join(root, ".next", "static", "chunks", "app.js"), "static fixture");
  await writeFile(path.join(root, "public", "brand.svg"), "<svg/>");

  const result = await prepareStandalone(root);
  assert.equal(await readFile(path.join(result.staticTarget, "chunks", "app.js"), "utf8"), "static fixture");
  assert.equal(await readFile(path.join(result.publicTarget, "brand.svg"), "utf8"), "<svg/>");
});

test("standalone preparation fails if Next.js did not produce a standalone server", async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), "zawada-standalone-missing-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await assert.rejects(prepareStandalone(root));
});
