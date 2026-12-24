import { describe, expect, it } from "vitest";
import { runtimeDatabaseUrl } from "../src/lib/database-env";

describe("production database connection isolation", () => {
  it("ignores the legacy DATABASE_URL in production runtime", () => {
    expect(runtimeDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: "postgresql://old.example/old" })).toBeUndefined();
  });

  it("uses only the newly provisioned ZAWADA_DATABASE_URL in production", () => {
    expect(runtimeDatabaseUrl({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://old.example/old",
      ZAWADA_DATABASE_URL: "postgresql://new.example/zawada",
    })).toBe("postgresql://new.example/zawada");
  });

  it("rejects legacy local database URLs in production unless explicit pre-merge smoke is enabled", () => {
    expect(runtimeDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: "postgresql://localhost/zawada_test" })).toBeUndefined();
    expect(runtimeDatabaseUrl({ NODE_ENV: "production", PREMERGE_SMOKE: "1", DATABASE_URL: "postgresql://localhost/zawada_test" })).toBe("postgresql://localhost/zawada_test");
    expect(runtimeDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: "postgresql://old.example/zawada_test" })).toBeUndefined();
    expect(runtimeDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: "postgresql://localhost/zawada" })).toBeUndefined();
  });

  it("allows legacy URLs only for local disposable development, test and build databases", () => {
    expect(runtimeDatabaseUrl({ NODE_ENV: "development", DATABASE_URL: "postgresql://localhost/zawada_demo" })).toBe("postgresql://localhost/zawada_demo");
    expect(runtimeDatabaseUrl({ NODE_ENV: "test", DATABASE_URL: "postgresql://127.0.0.1/zawada_test" })).toBe("postgresql://127.0.0.1/zawada_test");
    expect(runtimeDatabaseUrl({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build", DATABASE_URL: "postgresql://localhost/zawada_build" })).toBe("postgresql://localhost/zawada_build");
    expect(runtimeDatabaseUrl({ NODE_ENV: "development", DATABASE_URL: "postgresql://old.example/zawada_demo" })).toBeUndefined();
    expect(runtimeDatabaseUrl({ NODE_ENV: "development", DATABASE_URL: "postgresql://localhost/old_production" })).toBeUndefined();
  });

  it("prefers the new database setting in every environment", () => {
    expect(runtimeDatabaseUrl({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://old.example/old",
      ZAWADA_DATABASE_URL: "postgresql://new.example/zawada_test",
    })).toBe("postgresql://new.example/zawada_test");
  });
});
