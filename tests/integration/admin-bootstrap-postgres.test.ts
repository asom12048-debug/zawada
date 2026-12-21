import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { compare } from "bcryptjs";

const enabled = process.env.RUN_DB_TESTS === "true";
function isolatedUrl() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("Bootstrap integration test requires an isolated local _test database");
  }
  return url.href;
}
const url = enabled ? isolatedUrl() : "";
const db = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }) : undefined;

(enabled ? describe : describe.skip)("one-time admin bootstrap / PostgreSQL", () => {
  afterAll(async () => { await db?.$disconnect(); });
  it("requires confirmation, creates one admin, refuses repeat, and never prints credentials", async () => {
    if (await db!.user.count({ where: { role: "ADMIN" } })) return; // Never modify pre-existing admin accounts.
    const email = `bootstrap-${randomUUID()}@test.invalid`;
    const password = `Bootstrap-${randomUUID()}-secure`;
    const env = { ...process.env, DATABASE_URL: url, BOOTSTRAP_ADMIN_EMAIL: email, BOOTSTRAP_ADMIN_NAME: "Bootstrap Test", BOOTSTRAP_ADMIN_PASSWORD: password };
    const invoke = (confirm: boolean) => {
      try {
        const stdout = execFileSync("npx", ["--no-install", "tsx", "scripts/bootstrap-admin.ts"], {
          env: { ...env, CONFIRM_ADMIN_BOOTSTRAP: confirm ? "YES" : "NO" }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 20000,
        });
        return { success: true, output: stdout };
      } catch (error) {
        const result = error as { stdout?: Buffer; stderr?: Buffer };
        return { success: false, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
      }
    };
    try {
      expect(invoke(false).success).toBe(false);
      expect(await db!.user.findUnique({ where: { email } })).toBeNull();
      const first = invoke(true);
      expect(first.success).toBe(true);
      expect(first.output).not.toContain(password);
      const admin = await db!.user.findUniqueOrThrow({ where: { email } });
      expect(admin.role).toBe("ADMIN");
      expect(await compare(password, admin.passwordHash)).toBe(true);
      expect(invoke(true).success).toBe(false);
      expect(await db!.user.count({ where: { email } })).toBe(1);
    } finally {
      await db!.user.deleteMany({ where: { email } });
    }
  }, 70000);
});
