"use server";

import { createHash } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { retailerPassword } from "@/lib/retailer-phone";

export async function activateFieldShop(email: string, temporary: string, password: string) {
 if (typeof email !== "string" || !/^shop-[a-f0-9-]{36}@retailer\.invalid$/.test(email) || typeof temporary !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(temporary) || !retailerPassword.safeParse(password).success || temporary === password) return false;
 // Compatibility for previously issued activation credentials.
 const legacyDigest = createHash("sha256").update(temporary).digest("hex");
 try {
  const [candidate] = await prisma.$queryRaw<{ id: string; bcryptDigest: string | null }[]>`SELECT u."id", NULLIF(e."activationDigest", ${legacyDigest}) AS "bcryptDigest" FROM "User" u JOIN "RetailerStore" s ON s."ownerId" = u."id" JOIN "ShopFieldEnrollment" e ON e."storeId" = s."id" WHERE u."email" = ${email} AND u."role" = 'RETAILER' AND (e."activationDigest" = ${legacyDigest} OR e."activationDigest" LIKE '$2%') AND e."activationExpires" > NOW() AND e."activatedAt" IS NULL`;
  if (!candidate || (candidate.bcryptDigest && !await compare(temporary, candidate.bcryptDigest))) return false;
  const verifiedDigest = candidate.bcryptDigest ?? legacyDigest;
  const passwordHash = await hash(password, 12);
  return await prisma.$transaction(async tx => {
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${candidate.id} FOR UPDATE`;
   const consumed = await tx.$executeRaw`UPDATE "ShopFieldEnrollment" e SET "activatedAt" = NOW() FROM "RetailerStore" s WHERE e."storeId" = s."id" AND s."ownerId" = ${candidate.id} AND e."activationDigest" = ${verifiedDigest} AND e."activationExpires" > NOW() AND e."activatedAt" IS NULL`;
   if (consumed !== 1) return false;
   const changed = await tx.$executeRaw`UPDATE "User" SET "passwordHash" = ${passwordHash}, "passwordChangeRequired" = false, "updatedAt" = NOW() WHERE "id" = ${candidate.id} AND "role" = 'RETAILER'`;
   if (changed !== 1) throw new Error("Activation user update failed");
   return true;
  });
 } catch { return false; }
}
