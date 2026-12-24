import assert from "node:assert/strict";
import test from "node:test";
import { resolveMigrationDatabaseUrl } from "../../scripts/database-env.mjs";

test("production migrations ignore legacy database environment variables", () => {
  assert.equal(resolveMigrationDatabaseUrl({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://old.example/old",
    MIGRATION_DATABASE_URL: "postgresql://old.example/old",
  }), undefined);
});

test("production migrations use only the newly provisioned migration URL", () => {
  assert.equal(resolveMigrationDatabaseUrl({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://old.example/old",
    MIGRATION_DATABASE_URL: "postgresql://old.example/old",
    ZAWADA_MIGRATION_DATABASE_URL: "postgresql://new.example/zawada",
  }), "postgresql://new.example/zawada");
});

test("local development accepts only local disposable legacy database URLs", () => {
  assert.equal(resolveMigrationDatabaseUrl({ DATABASE_URL: "postgresql://localhost/zawada_demo" }), "postgresql://localhost/zawada_demo");
  assert.equal(resolveMigrationDatabaseUrl({ MIGRATION_DATABASE_URL: "postgresql://127.0.0.1/zawada_test" }), "postgresql://127.0.0.1/zawada_test");
  assert.equal(resolveMigrationDatabaseUrl({ DATABASE_URL: "postgresql://old.example/zawada_test" }), undefined);
  assert.equal(resolveMigrationDatabaseUrl({ DATABASE_URL: "postgresql://localhost/old_production" }), undefined);
});

test("CI may use a local ephemeral PostgreSQL service with its existing test database name", () => {
  assert.equal(resolveMigrationDatabaseUrl({ CI: "true", DATABASE_URL: "postgresql://localhost/jit_preflight" }), "postgresql://localhost/jit_preflight");
});


test("production Prisma CLI configuration ignores legacy database aliases", async () => {
  const { resolvePrismaConfigDatabaseUrl } = await import("../../scripts/database-env.mjs");
  assert.equal(resolvePrismaConfigDatabaseUrl({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://old.example/old",
    MIGRATION_DATABASE_URL: "postgresql://old.example/old",
    ZAWADA_DATABASE_URL: "postgresql://new.example/zawada",
  }), undefined);
  assert.equal(resolvePrismaConfigDatabaseUrl({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://old.example/old",
    ZAWADA_MIGRATION_DATABASE_URL: "postgresql://new-migrator.example/zawada",
  }), "postgresql://new-migrator.example/zawada");
});

test("non-production Prisma CLI prefers the new migration or runtime URL", async () => {
  const { resolvePrismaConfigDatabaseUrl } = await import("../../scripts/database-env.mjs");
  assert.equal(resolvePrismaConfigDatabaseUrl({
    NODE_ENV: "development",
    DATABASE_URL: "postgresql://old.example/old",
    ZAWADA_DATABASE_URL: "postgresql://new.example/zawada_demo",
  }), "postgresql://new.example/zawada_demo");
  assert.equal(resolvePrismaConfigDatabaseUrl({
    NODE_ENV: "development",
    DATABASE_URL: "postgresql://old.example/old",
    ZAWADA_MIGRATION_DATABASE_URL: "postgresql://new-migrator.example/zawada_demo",
  }), "postgresql://new-migrator.example/zawada_demo");
});


test("non-production Prisma CLI never falls back to remote legacy database URLs", async () => {
  const { resolvePrismaConfigDatabaseUrl } = await import("../../scripts/database-env.mjs");
  assert.equal(resolvePrismaConfigDatabaseUrl({
    NODE_ENV: "development",
    DATABASE_URL: "postgresql://old.example/old",
    MIGRATION_DATABASE_URL: "postgresql://old.example/old",
  }), undefined);
  assert.equal(resolvePrismaConfigDatabaseUrl({
    NODE_ENV: "development",
    DATABASE_URL: "postgresql://localhost/zawada_demo",
  }), "postgresql://localhost/zawada_demo");
});

test("production build may use the new runtime URL but never a legacy alias", async () => {
  const { resolvePrismaConfigDatabaseUrl } = await import("../../scripts/database-env.mjs");
  assert.equal(resolvePrismaConfigDatabaseUrl({
    NODE_ENV: "production",
    NEXT_PHASE: "phase-production-build",
    ZAWADA_DATABASE_URL: "postgresql://new.example/zawada",
    DATABASE_URL: "postgresql://old.example/old",
  }), "postgresql://new.example/zawada");
  assert.equal(resolvePrismaConfigDatabaseUrl({
    NODE_ENV: "production",
    NEXT_PHASE: "phase-production-build",
    DATABASE_URL: "postgresql://old.example/old",
  }), undefined);
});
