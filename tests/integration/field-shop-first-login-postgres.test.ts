import { randomBytes, randomUUID } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { describe, expect, it } from "vitest";
import { authorizeCredentials } from "@/auth";
import { activateFieldShop } from "@/app/(auth)/activate-shop/actions";

const describeDb = process.env.RUN_DB_TESTS === "true" ? describe : describe.skip;

describeDb("field-enrolled retailer first-login lifecycle", () => {
  it("accepts only the unexpired temporary secret, forces rotation, and consumes it once", async () => {
    const { prisma } = await import("@/lib/prisma");
    const agentEmail = `field-agent-${randomUUID()}@example.test`;
    const retailerEmail = `shop-${randomUUID()}@retailer.invalid`;
    const temporary = randomBytes(24).toString("base64url");
    const nextPassword = `Secure-${randomUUID()}-A9!`;
    const temporaryHash = await hash(temporary, 4);
    const agentHash = await hash(randomUUID(), 4);
    const agent = await prisma.user.create({
      data: { email: agentEmail, name: "Field agent fixture", role: "DRIVER", passwordHash: agentHash },
    });
    let retailerId: string | null = null;
    let storeId: string | null = null;
    const authorize = (password: string) => authorizeCredentials({ email: retailerEmail, password });
    try {
      await prisma.$executeRaw`INSERT INTO "ShopFieldAgent" ("userId", "grantedBy", "enabled") VALUES (${agent.id}, ${agent.id}, TRUE)`;
      const retailer = await prisma.user.create({
        data: {
          email: retailerEmail, name: "Field retailer fixture", role: "RETAILER",
          passwordHash: temporaryHash, passwordChangeRequired: true,
          retailerStore: { create: { shopName: "Fixture shop", city: "Bethlehem", zone: "Test", address: "Test address" } },
        },
        include: { retailerStore: true },
      });
      retailerId = retailer.id;
      storeId = retailer.retailerStore!.id;
      await prisma.$executeRaw`INSERT INTO "ShopFieldEnrollment" ("storeId", "agentId", "photo", "mime", "activationDigest") VALUES (${storeId}, ${agent.id}, ${new Uint8Array([0xff, 0xd8, 0xff])}, 'image/jpeg', ${temporaryHash})`;

      expect(retailerEmail).toMatch(/^shop-[a-f0-9-]{36}@retailer\.invalid$/);
      const [eligibility] = await prisma.$queryRaw<{ id: string; passwordHash: string; passwordChangeRequired: boolean; activatedAt: Date | null; activationDigest: string | null; activationExpires: Date }[]>`SELECT u.\"id\", u.\"passwordHash\", u.\"passwordChangeRequired\", e.\"activatedAt\", e.\"activationDigest\", e.\"activationExpires\" FROM \"User\" u JOIN \"RetailerStore\" s ON s.\"ownerId\" = u.\"id\" JOIN \"ShopFieldEnrollment\" e ON e.\"storeId\" = s.\"id\" WHERE u.\"email\" = ${retailerEmail} AND u.\"role\" = 'RETAILER' AND (e.\"activatedAt\" IS NOT NULL OR (u.\"passwordChangeRequired\" = TRUE AND e.\"activatedAt\" IS NULL AND e.\"activationDigest\" IS NOT NULL AND e.\"activationExpires\" > NOW()))`;
      expect(eligibility?.id).toBe(retailer.id);
      expect(eligibility?.passwordChangeRequired).toBe(true);
      expect(eligibility?.activationDigest).toBe(temporaryHash);
      expect(eligibility?.activationExpires.getTime()).toBeGreaterThan(Date.now());
      expect(await compare(temporary, eligibility.passwordHash)).toBe(true);

      const firstLogin = await authorize(temporary);
      expect(firstLogin).toMatchObject({ id: retailer.id, role: "RETAILER" });
      expect(await authorize("wrong-temporary-secret")).toBeNull();

      const nextHash = await hash(nextPassword, 4);
      await prisma.user.update({
        where: { id: retailer.id },
        data: { passwordHash: nextHash, passwordChangeRequired: false },
      });
      const [consumed] = await prisma.$queryRaw<{ activatedAt: Date | null; activationDigest: string | null }[]>`
        SELECT "activatedAt", "activationDigest" FROM "ShopFieldEnrollment" WHERE "storeId" = ${storeId}
      `;
      expect(consumed?.activatedAt).toBeInstanceOf(Date);
      expect(consumed?.activationDigest).toBeNull();
      expect(await authorize(temporary)).toBeNull();
      expect(await authorize(nextPassword)).toMatchObject({ id: retailer.id, role: "RETAILER" });
      expect(await compare(nextPassword, (await prisma.user.findUniqueOrThrow({ where: { id: retailer.id } })).passwordHash)).toBe(true);
    } finally {
      if (storeId) {
        await prisma.$executeRaw`DELETE FROM "ShopFieldEnrollment" WHERE "storeId" = ${storeId}`;
        await prisma.$executeRaw`DELETE FROM "RetailerStore" WHERE "id" = ${storeId}`;
      }
      await prisma.$executeRaw`DELETE FROM "ShopFieldAgent" WHERE "userId" = ${agent.id}`;
      if (retailerId) await prisma.user.delete({ where: { id: retailerId } });
      await prisma.user.delete({ where: { id: agent.id } });
    }
  }, 20_000);

  it("rejects an expired temporary secret", async () => {
    const { prisma } = await import("@/lib/prisma");
    const agent = await prisma.user.create({
      data: { email: `expired-agent-${randomUUID()}@example.test`, name: "Expired agent", role: "DRIVER", passwordHash: await hash(randomUUID(), 4) },
    });
    let retailerId: string | null = null;
    let storeId: string | null = null;
    const retailerEmail = `shop-${randomUUID()}@retailer.invalid`;
    const temporary = randomBytes(24).toString("base64url");
    const temporaryHash = await hash(temporary, 4);

    try {
      await prisma.$executeRaw`INSERT INTO "ShopFieldAgent" ("userId", "grantedBy", "enabled") VALUES (${agent.id}, ${agent.id}, TRUE)`;
      const retailer = await prisma.user.create({
        data: { email: retailerEmail, name: "Expired retailer", role: "RETAILER", passwordHash: temporaryHash, passwordChangeRequired: true,
          retailerStore: { create: { shopName: "Expired shop", city: "Bethlehem", zone: "Test", address: "Test address" } } },
        include: { retailerStore: true },
      });
      retailerId = retailer.id;
      storeId = retailer.retailerStore!.id;
      await prisma.$executeRaw`INSERT INTO "ShopFieldEnrollment" ("storeId", "agentId", "photo", "mime", "activationDigest", "activationExpires") VALUES (${storeId}, ${agent.id}, ${new Uint8Array([0xff, 0xd8, 0xff])}, 'image/jpeg', ${temporaryHash}, NOW() - INTERVAL '1 minute')`;
      const result = await authorizeCredentials({ email: retailerEmail, password: temporary });
      expect(result).toBeNull();
    } finally {
      if (storeId) {
        await prisma.$executeRaw`DELETE FROM "ShopFieldEnrollment" WHERE "storeId" = ${storeId}`;
        await prisma.$executeRaw`DELETE FROM "RetailerStore" WHERE "id" = ${storeId}`;
      }
      await prisma.$executeRaw`DELETE FROM "ShopFieldAgent" WHERE "userId" = ${agent.id}`;
      if (retailerId) await prisma.user.delete({ where: { id: retailerId } });
      await prisma.user.delete({ where: { id: agent.id } });
    }
  }, 20_000);

  it("activates a field-enrolled shop once and clears the forced password rotation", async () => {
    const { prisma } = await import("@/lib/prisma");
    const agent = await prisma.user.create({
      data: { email: `activation-agent-${randomUUID()}@example.test`, name: "Activation agent", role: "DRIVER", passwordHash: await hash(randomUUID(), 4) },
    });
    let retailerId: string | null = null;
    let storeId: string | null = null;
    const retailerEmail = `shop-${randomUUID()}@retailer.invalid`;
    const temporary = randomBytes(24).toString("base64url");
    const initialPassword = `Initial-${randomUUID()}-A9!`;
    const chosenPassword = `Chosen-${randomUUID()}-A9!`;
    const competingPassword = `Competing-${randomUUID()}-A9!`;
    try {
      await prisma.$executeRaw`INSERT INTO "ShopFieldAgent" ("userId", "grantedBy", "enabled") VALUES (${agent.id}, ${agent.id}, TRUE)`;
      const retailer = await prisma.user.create({
        data: {
          email: retailerEmail, name: "Activation retailer", role: "RETAILER",
          passwordHash: await hash(initialPassword, 4), passwordChangeRequired: true,
          retailerStore: { create: { shopName: "Activation fixture", city: "Bethlehem", zone: "Test", address: "Test address" } },
        },
        include: { retailerStore: true },
      });
      retailerId = retailer.id;
      storeId = retailer.retailerStore!.id;
      await prisma.$executeRaw`INSERT INTO "ShopFieldEnrollment" ("storeId", "agentId", "photo", "mime", "activationDigest") VALUES (${storeId}, ${agent.id}, ${new Uint8Array([0xff, 0xd8, 0xff])}, 'image/jpeg', ${await hash(temporary, 4)})`;

      const activations = await Promise.all([
        activateFieldShop(retailerEmail, temporary, chosenPassword),
        activateFieldShop(retailerEmail, temporary, competingPassword),
      ]);
      expect(activations.filter(Boolean)).toHaveLength(1);
      const winningPassword = activations[0] ? chosenPassword : competingPassword;
      const [state] = await prisma.$queryRaw<{ activatedAt: Date | null; activationDigest: string | null; passwordChangeRequired: boolean }[]>`
        SELECT e."activatedAt", e."activationDigest", u."passwordChangeRequired"
        FROM "ShopFieldEnrollment" e JOIN "RetailerStore" s ON s."id" = e."storeId"
        JOIN "User" u ON u."id" = s."ownerId" WHERE e."storeId" = ${storeId}
      `;
      expect(state?.activatedAt).toBeInstanceOf(Date);
      expect(state?.activationDigest).toBeNull();
      expect(state?.passwordChangeRequired).toBe(false);
      expect(await activateFieldShop(retailerEmail, temporary, `Another-${randomUUID()}-A9!`)).toBe(false);
      expect(await authorizeCredentials({ email: retailerEmail, password: winningPassword })).toMatchObject({ id: retailer.id, role: "RETAILER" });
      expect(await authorizeCredentials({ email: retailerEmail, password: initialPassword })).toBeNull();
    } finally {
      if (storeId) {
        await prisma.$executeRaw`DELETE FROM "ShopFieldEnrollment" WHERE "storeId" = ${storeId}`;
        await prisma.$executeRaw`DELETE FROM "RetailerStore" WHERE "id" = ${storeId}`;
      }
      await prisma.$executeRaw`DELETE FROM "ShopFieldAgent" WHERE "userId" = ${agent.id}`;
      if (retailerId) await prisma.user.delete({ where: { id: retailerId } });
      await prisma.user.delete({ where: { id: agent.id } });
    }
  }, 20_000);

});
