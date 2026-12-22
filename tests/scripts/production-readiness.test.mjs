import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const run = (env) => spawnSync(process.execPath, ["scripts/validate-production-env.mjs"], { encoding: "utf8", env: { PATH: process.env.PATH, ...env } });
const validBase = {
  DATABASE_URL: "postgresql://jit_app:secret@db.example/prod?sslmode=verify-full",
  MIGRATION_DATABASE_URL: "postgresql://jit_migrator:secret@db.example/prod?sslmode=verify-full",
  AUTH_SECRET: "a-secure-random-value-with-more-than-32-characters",
  AUTH_TRUST_HOST: "true",
};

test("production env validation fails closed when values are absent", () => {
  const result = run({});
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /DATABASE_URL is required/);
  assert.doesNotMatch(result.stderr, /undefined.*password/i);
});

test("production env validation rejects placeholders, superusers, and missing TLS", () => {
  const result = run({ DATABASE_URL: "postgresql://postgres:secret@db.example/prod", AUTH_SECRET: "replace-with-a-long-placeholder-secret", AUTH_TRUST_HOST: "true" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /superuser-style/);
  assert.match(result.stderr, /must require TLS/);
  assert.match(result.stderr, /placeholder/);
});

test("production env validation rejects test and demo bypass flags", () => {
  for (const [name, value] of [
    ["PLAYWRIGHT_E2E", "1"],
    ["RUN_DB_E2E", "true"],
    ["ZAWADA_E2E_DESTRUCTIVE", "true"],
    ["ALLOW_DEMO_SEED", "true"],
  ]) {
    const result = run({ ...validBase, [name]: value });
    assert.notEqual(result.status, 0, `${name} must fail production validation`);
    assert.match(result.stderr, new RegExp(`${name} must not be enabled in production`));
  }
});

test("production env validation accepts separate least-privilege TLS roles", () => {
  const result = run(validBase);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /validation passed/);
  assert.doesNotMatch(result.stdout, /a-secure-random-value/);
});

test("production env validation rejects shared runtime and migration roles", () => {
  const result = run({ ...validBase, MIGRATION_DATABASE_URL: validBase.DATABASE_URL });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /must use different database roles/);
});

test("insecure database override is rejected outside CI", () => {
  const result = run({ ...validBase, DATABASE_URL: "postgresql://jit_app:secret@localhost/prod?sslmode=disable", MIGRATION_DATABASE_URL: "postgresql://jit_migrator:secret@localhost/prod?sslmode=disable", ALLOW_INSECURE_DATABASE: "true" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /restricted to CI/);
});

test("insecure database override is limited to disposable local CI", () => {
  const local = run({ ...validBase, DATABASE_URL: "postgresql://jit_app:secret@localhost/prod?sslmode=disable", MIGRATION_DATABASE_URL: "postgresql://jit_migrator:secret@localhost/prod?sslmode=disable", ALLOW_INSECURE_DATABASE: "true", CI: "true" });
  assert.equal(local.status, 0, local.stderr);

  const remote = run({ ...validBase, DATABASE_URL: "postgresql://jit_app:secret@db.example/prod?sslmode=disable", MIGRATION_DATABASE_URL: "postgresql://jit_migrator:secret@db.example/prod?sslmode=disable", ALLOW_INSECURE_DATABASE: "true", CI: "true" });
  assert.notEqual(remote.status, 0);
  assert.match(remote.stderr, /only target local disposable PostgreSQL/);
});
