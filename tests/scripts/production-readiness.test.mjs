import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const run = (env) => spawnSync(process.execPath, ["scripts/validate-production-env.mjs"], { encoding: "utf8", env: { PATH: process.env.PATH, ...env } });
const validBase = {
  ZAWADA_DATABASE_URL: "postgresql://zawada_app:secret@db.example/prod?sslmode=verify-full",
  ZAWADA_MIGRATION_DATABASE_URL: "postgresql://zawada_migrator:secret@db.example/prod?sslmode=verify-full",
  AUTH_SECRET: "a-secure-random-value-with-more-than-32-characters",
  AUTH_TRUST_HOST: "true",
  DISTRIBUTED_RATE_LIMIT_ENABLED: "true",
  RATE_LIMIT_TRUSTED_PROXY: "true",
  DISTRIBUTED_RATE_LIMIT_REST_URL: "https://rate-limit.example.test",
  DISTRIBUTED_RATE_LIMIT_REST_TOKEN: "ci-only-provider-token",
};

test("production env validation fails closed when values are absent", () => {
  const result = run({});
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ZAWADA_DATABASE_URL is required/);
  assert.doesNotMatch(result.stderr, /undefined.*password/i);
});

test("production env validation rejects placeholders, superusers, and missing TLS", () => {
  const result = run({ ZAWADA_DATABASE_URL: "postgresql://postgres:secret@db.example/prod", AUTH_SECRET: "replace-with-a-long-placeholder-secret", AUTH_TRUST_HOST: "true" });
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

test("production env validation requires a provider-neutral distributed rate limiter behind trusted ingress", () => {
  for (const [name, value] of [
    ["DISTRIBUTED_RATE_LIMIT_ENABLED", "false"],
    ["RATE_LIMIT_TRUSTED_PROXY", "false"],
    ["DISTRIBUTED_RATE_LIMIT_REST_TOKEN", ""],
    ["DISTRIBUTED_RATE_LIMIT_REST_URL", "http://rate-limit.example.test"],
  ]) {
    const result = run({ ...validBase, [name]: value });
    assert.notEqual(result.status, 0, `${name} must fail production validation`);
  }
  const missing = { ...validBase };
  delete missing.DISTRIBUTED_RATE_LIMIT_REST_URL;
  const result = run(missing);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /DISTRIBUTED_RATE_LIMIT_REST_URL is required/);
});

test("legacy vendor credentials cannot satisfy the new provider-neutral rate-limit contract", () => {
  const legacyOnly = { ...validBase };
  delete legacyOnly.DISTRIBUTED_RATE_LIMIT_REST_URL;
  delete legacyOnly.DISTRIBUTED_RATE_LIMIT_REST_TOKEN;
  legacyOnly.UPSTASH_REDIS_REST_URL = "https://old-account.example.test";
  legacyOnly.UPSTASH_REDIS_REST_TOKEN = "old-account-token";
  legacyOnly.REDIS_RATE_LIMIT_ENABLED = "true";
  const result = run(legacyOnly);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /DISTRIBUTED_RATE_LIMIT_REST_URL is required/);
  assert.match(result.stderr, /DISTRIBUTED_RATE_LIMIT_REST_TOKEN is required/);
});

test("legacy database URLs cannot satisfy the new production database contract", () => {
  const legacyOnly = { ...validBase };
  delete legacyOnly.ZAWADA_DATABASE_URL;
  delete legacyOnly.ZAWADA_MIGRATION_DATABASE_URL;
  legacyOnly.DATABASE_URL = "postgresql://old_app:secret@old.example/old?sslmode=verify-full";
  legacyOnly.MIGRATION_DATABASE_URL = "postgresql://old_migrator:secret@old.example/old?sslmode=verify-full";
  const result = run(legacyOnly);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ZAWADA_DATABASE_URL is required/);
  assert.match(result.stderr, /ZAWADA_MIGRATION_DATABASE_URL is required/);
});

test("production env validation rejects retired provider and database credentials", () => {
  const legacy = {
    ...validBase,
    DATABASE_URL: "postgresql://old:secret@old.example/old?sslmode=verify-full",
    NEXTAUTH_SECRET: "old-auth-secret",
    UPSTASH_REDIS_REST_URL: "https://old.example.test",
    UPSTASH_REDIS_REST_TOKEN: "old-token",
    TWILIO_VERIFY_API_KEY: "old-twilio-key",
    PASSWORD_RESET_RESEND_API_KEY: "old-resend-key",
    RETAILER_VERIFICATION_MODE: "twilio",
  };
  const result = run(legacy);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /DATABASE_URL is retired/);
  assert.match(result.stderr, /NEXTAUTH_SECRET is retired/);
  assert.match(result.stderr, /UPSTASH_REDIS_REST_TOKEN is retired/);
  assert.match(result.stderr, /TWILIO_VERIFY_API_KEY is retired/);
  assert.match(result.stderr, /PASSWORD_RESET_RESEND_API_KEY is retired/);
  assert.match(result.stderr, /RETAILER_VERIFICATION_MODE=twilio is retired/);
});

test("production env validation rejects shared runtime and migration roles", () => {
  const result = run({ ...validBase, ZAWADA_MIGRATION_DATABASE_URL: validBase.ZAWADA_DATABASE_URL });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /must use different database roles/);
});

test("production env validation rejects mismatched database targets", () => {
  const mismatches = [
    { ZAWADA_MIGRATION_DATABASE_URL: "postgresql://zawada_migrator:secret@other.example/prod?sslmode=verify-full" },
    { ZAWADA_MIGRATION_DATABASE_URL: "postgresql://zawada_migrator:secret@db.example/other?sslmode=verify-full" },
    { ZAWADA_MIGRATION_DATABASE_URL: "postgresql://zawada_migrator:secret@db.example/prod?sslmode=verify-full&schema=tenant" },
  ];
  for (const override of mismatches) {
    const result = run({ ...validBase, ...override });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /must target the same host, port, database, and schema/);
  }
});

test("insecure database override is rejected outside CI", () => {
  const result = run({ ...validBase, ZAWADA_DATABASE_URL: "postgresql://zawada_app:secret@localhost/prod?sslmode=disable", ZAWADA_MIGRATION_DATABASE_URL: "postgresql://zawada_migrator:secret@localhost/prod?sslmode=disable", ALLOW_INSECURE_DATABASE: "true" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /restricted to CI/);
});

test("insecure database override is limited to disposable local CI", () => {
  const local = run({ ...validBase, ZAWADA_DATABASE_URL: "postgresql://zawada_app:secret@localhost/prod?sslmode=disable", ZAWADA_MIGRATION_DATABASE_URL: "postgresql://zawada_migrator:secret@localhost/prod?sslmode=disable", ALLOW_INSECURE_DATABASE: "true", CI: "true" });
  assert.equal(local.status, 0, local.stderr);

  const remote = run({ ...validBase, ZAWADA_DATABASE_URL: "postgresql://zawada_app:secret@db.example/prod?sslmode=disable", ZAWADA_MIGRATION_DATABASE_URL: "postgresql://zawada_migrator:secret@db.example/prod?sslmode=disable", ALLOW_INSECURE_DATABASE: "true", CI: "true" });
  assert.notEqual(remote.status, 0);
  assert.match(remote.stderr, /only target local disposable PostgreSQL/);
});
