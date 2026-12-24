import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(path, "utf8");

describe("runtime provider detachment", () => {
  it("does not ship a legacy SMS provider endpoint or outbound adapter", () => {
    const value = source("src/lib/retailer-sms-verify.ts");
    expect(value).not.toContain("verify.twilio.com");
    expect(value).not.toContain("TWILIO_VERIFY");
    expect(value).not.toContain("fetch(");
    expect(value).toContain("return false");
  });

  it("keeps self-service email recovery disabled without a configured provider", () => {
    const value = source("src/app/(auth)/password-recovery-actions.ts");
    expect(value).not.toContain("RESEND_EMAILS_URL");
    expect(value).not.toContain("fetch(");
    expect(value).not.toContain("issuePasswordReset(");
    expect(value).not.toContain("consumePasswordReset(");
    expect(value).toContain("return disabled;");
  });

  it("does not ship old provider credentials, production database aliases or a private Prisma mirror", () => {
    for (const path of [".env.example", ".env.production.example", "src/middleware.ts", "src/lib/distributed-rate-limit.mjs"]) {
      const value = source(path);
      expect(value).not.toContain("UPSTASH_REDIS_REST_URL");
      expect(value).not.toContain("UPSTASH_REDIS_REST_TOKEN");
    }
    const validator = source("scripts/validate-production-env.mjs");
    expect(validator).toContain('"UPSTASH_REDIS_REST_URL"');
    expect(validator).toContain('"UPSTASH_REDIS_REST_TOKEN"');
    const productionEnv = source(".env.production.example");
    expect(productionEnv).not.toMatch(/^DATABASE_URL=/m);
    expect(productionEnv).not.toMatch(/^MIGRATION_DATABASE_URL=/m);
    expect(source("src/lib/prisma.ts")).toContain("productionRuntime");
    expect(source("src/middleware.ts")).not.toContain("process.env.NEXTAUTH_SECRET");
    expect(source("src/auth.ts")).not.toContain("process.env.NEXTAUTH_SECRET");
    expect(() => readFileSync(".env.prisma-mirror.example", "utf8")).toThrow();
    expect(source("package.json")).not.toContain("generate-prisma-with-mirror");
  });
});
