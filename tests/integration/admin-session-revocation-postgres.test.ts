import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { credentialVersion } from "@/lib/auth-credential-version";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ getToken: vi.fn() }));
vi.mock("next-auth/jwt", () => ({ getToken: mocks.getToken }));
const describeDb = process.env.RUN_DB_TESTS === "true" ? describe : describe.skip;

describeDb("real PostgreSQL session revocation through session-state HTTP handler", () => {
  it("accepts old session, rejects it after reset, then accepts new credential stamp and requires rotation", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { GET } = await import("../../src/app/api/internal/session-state/route");
    const secret = "isolated-postgres-session-revocation-secret";
    vi.stubEnv("NEXTAUTH_SECRET", secret);
    vi.stubEnv("AUTH_SECRET", secret);
    const oldHash = await hash(randomUUID(), 4);
    const nextHash = await hash(randomUUID(), 4);
    const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Session revocation fixture", role: "DRIVER", passwordHash: oldHash } });
    const request = () => new NextRequest(testRequest("/api/internal/session-state"));
    try {
      mocks.getToken.mockResolvedValue({ id: user.id, role: "DRIVER", credentialVersion: credentialVersion(oldHash, secret) });
      expect((await GET(request())).status).toBe(200);
      await prisma.user.update({ where: { id: user.id }, data: { passwordHash: nextHash, passwordChangeRequired: true } });
      expect((await GET(request())).status).toBe(401);
      mocks.getToken.mockResolvedValue({ id: user.id, role: "DRIVER", credentialVersion: credentialVersion(nextHash, secret) });
      const fresh = await GET(request());
      expect(fresh.status).toBe(200);
      expect(await fresh.json()).toEqual({ role: "DRIVER", passwordChangeRequired: true });
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
      vi.unstubAllEnvs();
      mocks.getToken.mockReset();
    }
  }, 20_000);
});
