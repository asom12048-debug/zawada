import { describe, expect, it } from "vitest";
import { assertAuthSecretConfigured } from "../src/lib/auth-startup-check";

describe("authentication startup preflight", () => {
  it("fails closed when neither secret is configured", () => {
    expect(() => assertAuthSecretConfigured({})).toThrow(/set AUTH_SECRET/);
    expect(() => assertAuthSecretConfigured({ AUTH_SECRET: "  ", NEXTAUTH_SECRET: "" })).toThrow(/set AUTH_SECRET/);
  });

  it("accepts the existing supported secret aliases", () => {
    expect(() => assertAuthSecretConfigured({ AUTH_SECRET: "test-only-value" })).not.toThrow();
    expect(() => assertAuthSecretConfigured({ NEXTAUTH_SECRET: "test-only-value" })).not.toThrow();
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
