import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { resolvePrismaConfigDatabaseUrl } from "../../scripts/database-env.mjs";

test("Prisma generation uses the standard project CLI without a private mirror", async () => {
  const [pkg, prismaConfig, generator, envExample] = await Promise.all([
    readFile("package.json", "utf8"),
    readFile("prisma.config.ts", "utf8"),
    readFile("scripts/prisma-client.mjs", "utf8"),
    readFile(".env.example", "utf8"),
  ]);
  const scripts = JSON.parse(pkg).scripts;
  assert.match(scripts["db:generate"], /scripts\\/prisma-client\\.mjs generate/);
  assert.equal(scripts["db:generate:mirror"], undefined);
  assert.equal(scripts["db:generate:dry-run"], undefined);
  assert.doesNotMatch(prismaConfig, /PRISMA_ENGINES_MIRROR/);
  assert.match(generator, /node_modules\\/prisma\\/build\\/index\\.js/);
  assert.doesNotMatch(envExample, /PRISMA_ENGINES_MIRROR/);
});

test("Prisma configuration delegates datasource selection to the isolated database resolver", async () => {
  const [config, schema, clientScript] = await Promise.all([
    readFile("prisma.config.ts", "utf8"),
    readFile("prisma/schema.prisma", "utf8"),
    readFile("scripts/prisma-client.mjs", "utf8"),
  ]);

  assert.match(config, /import\\s*\\{\\s*resolvePrismaConfigDatabaseUrl\\s*\\}\\s*from\\s*["']\\.\\/scripts\\/database-env\\.mjs["']/);
  assert.match(config, /url:\\s*resolvePrismaConfigDatabaseUrl\\(\\)/);
  assert.doesNotMatch(config, /process\\.env\\.DATABASE_URL/);
  assert.match(schema, /provider\\s*=\\s*"postgresql"/);
  assert.match(schema, /output\\s*=\\s*"\\.\\.\\/src\\/generated\\/prisma"/);
  assert.match(clientScript, /\\.client-manifest\\.json/);

  assert.equal(
    resolvePrismaConfigDatabaseUrl({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://legacy.example/legacy",
      MIGRATION_DATABASE_URL: "postgresql://legacy.example/legacy_migrations",
    }),
    undefined,
    "production Prisma config must reject legacy aliases",
  );
  assert.equal(
    resolvePrismaConfigDatabaseUrl({
      NODE_ENV: "production",
      ZAWADA_MIGRATION_DATABASE_URL: "postgresql://fresh.example/zawada_migrations",
    }),
    "postgresql://fresh.example/zawada_migrations",
  );
  assert.equal(
    resolvePrismaConfigDatabaseUrl({
      NODE_ENV: "production",
      NEXT_PHASE: "phase-production-build",
      ZAWADA_DATABASE_URL: "postgresql://fresh.example/zawada",
      DATABASE_URL: "postgresql://legacy.example/legacy",
    }),
    "postgresql://fresh.example/zawada",
  );
});
