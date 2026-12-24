import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Prisma generation uses the standard project CLI without a private mirror", async () => {
  const [pkg, prismaConfig, generator, envExample] = await Promise.all([
    readFile("package.json", "utf8"),
    readFile("prisma.config.ts", "utf8"),
    readFile("scripts/prisma-client.mjs", "utf8"),
    readFile(".env.example", "utf8"),
  ]);
  const scripts = JSON.parse(pkg).scripts;
  assert.match(scripts["db:generate"], /scripts\/prisma-client\.mjs generate/);
  assert.equal(scripts["db:generate:mirror"], undefined);
  assert.equal(scripts["db:generate:dry-run"], undefined);
  assert.doesNotMatch(prismaConfig, /PRISMA_ENGINES_MIRROR/);
  assert.match(generator, /node_modules\/prisma\/build\/index\.js/);
  assert.doesNotMatch(envExample, /PRISMA_ENGINES_MIRROR/);
});

test("Prisma configuration obtains the datasource from the new runtime environment", async () => {
  const [config, schema, clientScript] = await Promise.all([
    readFile("prisma.config.ts", "utf8"),
    readFile("prisma/schema.prisma", "utf8"),
    readFile("scripts/prisma-client.mjs", "utf8"),
  ]);
  assert.match(config, /url:\s*process\.env\.ZAWADA_DATABASE_URL\s*\?\?\s*process\.env\.DATABASE_URL/s);
  assert.match(schema, /provider\s*=\s*"postgresql"/);
  assert.match(schema, /output\s*=\s*"\.\.\/src\/generated\/prisma"/);
  assert.match(clientScript, /\.client-manifest\.json/);
});
