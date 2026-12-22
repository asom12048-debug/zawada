import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { describe, expect, it, vi } from "vitest";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ requireRole: vi.fn() }));
vi.mock("@/lib/authorize", async original => ({ ...(await original<typeof import("@/lib/authorize")>()), requireRole: mocks.requireRole }));
const describeDb = process.env.RUN_DB_TESTS === "true" ? describe : describe.skip;
const jsonRequest = (userId: string) => new Request(testRequest("/api/admin/users/reset-password").url, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId }),
});

describeDb("admin password reset denial audit", () => {
  it("persists self-reset and missing-target denials without changing credentials", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { POST } = await import("../../src/app/api/admin/users/reset-password/route");
    const originalHash = await hash(randomUUID(), 4);
    const admin = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Audit admin fixture", role: "ADMIN", passwordHash: originalHash } });
    const missingId = randomUUID();
    mocks.requireRole.mockResolvedValue({ user: { id: admin.id, role: "ADMIN" } });
    try {
      expect((await POST(jsonRequest(admin.id))).status).toBe(403);
      expect((await POST(jsonRequest(missingId))).status).toBe(404);
      const rows = await prisma.$queryRaw<{ targetId: string; outcome: string; requestId: string }[]>`
        SELECT "targetId", "outcome", "requestId" FROM "AdminPasswordResetAudit"
        WHERE "actorId" = ${admin.id} ORDER BY "createdAt"`;
      expect(rows).toHaveLength(2);
      expect(rows).toEqual(expect.arrayContaining([
        expect.objectContaining({ targetId: admin.id, outcome: "SELF_RESET_FORBIDDEN" }),
        expect.objectContaining({ targetId: missingId, outcome: "USER_NOT_FOUND" }),
      ]));
      expect(rows.every(row => Boolean(row.requestId))).toBe(true);
      const unchanged = await prisma.user.findUniqueOrThrow({ where: { id: admin.id } });
      expect(unchanged.passwordHash).toBe(originalHash);
    } finally {
      await prisma.$executeRaw`DELETE FROM "AdminPasswordResetAudit" WHERE "actorId" = ${admin.id}`;
      await prisma.user.delete({ where: { id: admin.id } });
      vi.resetAllMocks();
    }
  }, 30_000);
});
