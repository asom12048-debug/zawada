import { randomUUID } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { credentialVersion } from "@/lib/auth-credential-version";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), getServerSession: vi.fn(), getToken: vi.fn() }));
vi.mock("@/lib/authorize", async original => ({ ...(await original<typeof import("@/lib/authorize")>()), requireRole: mocks.requireRole }));
vi.mock("next-auth", () => ({ getServerSession: mocks.getServerSession }));
vi.mock("next-auth/jwt", () => ({ getToken: mocks.getToken }));
const describeDb = process.env.RUN_DB_TESTS === "true" ? describe : describe.skip;
const jsonRequest = (path: string, body: unknown) => new Request(testRequest(path).url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describeDb("ADMIN reset -> revoked session -> temporary credential -> mandatory rotation", () => {
  it("uses real PostgreSQL and all three API handlers, never persisting the temporary password", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { POST: reset } = await import("../../src/app/api/admin/users/reset-password/route");
    const { POST: rotate } = await import("../../src/app/api/account/change-password/route");
    const { GET: sessionState } = await import("../../src/app/api/internal/session-state/route");
    const secret = "isolated-admin-reset-journey-secret";
    vi.stubEnv("NEXTAUTH_SECRET", secret);
    vi.stubEnv("AUTH_SECRET", secret);
    const admin = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Reset admin fixture", role: "ADMIN", passwordHash: await hash(randomUUID(), 4) } });
    const oldPassword = "Previous-Password-123!";
    const oldHash = await hash(oldPassword, 4);
    const target = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Reset target fixture", role: "DRIVER", passwordHash: oldHash } });
    const stateRequest = () => new NextRequest(testRequest("/api/internal/session-state"));
    try {
      mocks.requireRole.mockResolvedValue({ user: { id: admin.id, role: "ADMIN" } });
      mocks.getServerSession.mockResolvedValue({ user: { id: target.id, role: "DRIVER" } });
      mocks.getToken.mockResolvedValue({ id: target.id, role: "DRIVER", credentialVersion: credentialVersion(oldHash, secret) });
      expect((await sessionState(stateRequest())).status).toBe(200);
      const response = await reset(jsonRequest("/api/admin/users/reset-password", { userId: target.id }));
      expect(response.status).toBe(200);
      const payload = await response.json() as { data: { temporaryPassword: string } };
      const temporaryPassword = payload.data.temporaryPassword;
      expect(temporaryPassword.length).toBeGreaterThanOrEqual(24);
      const afterReset = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
      expect(afterReset.passwordChangeRequired).toBe(true);
      expect(await compare(temporaryPassword, afterReset.passwordHash)).toBe(true);
      expect(await compare(oldPassword, afterReset.passwordHash)).toBe(false);
      expect(afterReset.passwordHash).not.toContain(temporaryPassword);
      expect((await sessionState(stateRequest())).status).toBe(401);
      const audits = await prisma.$queryRaw<{ outcome: string; requestId: string }[]>`SELECT "outcome", "requestId" FROM "AdminPasswordResetAudit" WHERE "actorId" = ${admin.id} AND "targetId" = ${target.id}`;
      expect(audits).toHaveLength(1);
      expect(audits[0]?.outcome).toBe("SUCCESS");
      mocks.getToken.mockResolvedValue({ id: target.id, role: "DRIVER", credentialVersion: credentialVersion(afterReset.passwordHash, secret) });
      expect(await (await sessionState(stateRequest())).json()).toEqual({ role: "DRIVER", passwordChangeRequired: true });
      const newPassword = "Final-Password-123456!";
      const rotation = await rotate(jsonRequest("/api/account/change-password", { currentPassword: temporaryPassword, newPassword, confirmPassword: newPassword }));
      expect(rotation.status).toBe(200);
      const final = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
      expect(final.passwordChangeRequired).toBe(false);
      expect(await compare(newPassword, final.passwordHash)).toBe(true);
      expect(await compare(temporaryPassword, final.passwordHash)).toBe(false);
      expect((await sessionState(stateRequest())).status).toBe(401);
      mocks.getToken.mockResolvedValue({ id: target.id, role: "DRIVER", credentialVersion: credentialVersion(final.passwordHash, secret) });
      expect((await sessionState(stateRequest())).status).toBe(200);
    } finally {
      await prisma.$executeRaw`DELETE FROM "AdminPasswordResetAudit" WHERE "actorId" = ${admin.id} AND "targetId" = ${target.id}`;
      await prisma.$executeRaw`DELETE FROM "AdminPasswordResetLimit" WHERE ("scope" = 'ACTOR' AND "subjectId" = ${admin.id}) OR ("scope" = 'TARGET' AND "subjectId" = ${target.id})`;
      await prisma.user.delete({ where: { id: target.id } });
      await prisma.user.delete({ where: { id: admin.id } });
      vi.unstubAllEnvs();
      vi.resetAllMocks();
    }
  }, 30_000);
});
