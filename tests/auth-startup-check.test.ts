import { describe, expect, it } from "vitest";
import { assertAuthSecretConfigured } from "../src/lib/auth-startup-check";

describe("authentication startup preflight", () => {
  it("fails closed when the new application secret is absent", () => {
    expect(() => assertAuthSecretConfigured({})).toThrow(/set a new AUTH_SECRET/);
    expect(() => assertAuthSecretConfigured({ AUTH_SECRET: "  " })).toThrow(/set a new AUTH_SECRET/);
  });

  it("accepts only AUTH_SECRET and ignores the legacy NextAuth alias", () => {
    expect(() => assertAuthSecretConfigured({ AUTH_SECRET: "test-only-value" })).not.toThrow();
    expect(() => assertAuthSecretConfigured({ NEXTAUTH_SECRET: "old-secret" } as NodeJS.ProcessEnv)).toThrow(/set a new AUTH_SECRET/);
  });

  it("never includes configured secret values in errors", () => {
    const sensitive = "test-only-sensitive-value";
    expect(() => assertAuthSecretConfigured({ AUTH_SECRET: sensitive })).not.toThrow();
    try {
      assertAuthSecretConfigured({});
    } catch (error) {
      expect(String(error)).not.toContain(sensitive);
    }
  });
});
