import { compare, hash } from "bcryptjs";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/auth";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { retailerPassword } from "@/lib/retailer-phone";

const schema = z.object({ currentPassword: z.string().min(1).max(1024), newPassword: z.string().min(1).max(128) }).strict();
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new HttpError(401, "UNAUTHORIZED");
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const input = schema.parse(await request.json());
    if (input.currentPassword === input.newPassword) throw new HttpError(400, "PASSWORD_REUSE");
    const account = await prisma.user.findUnique({ where: { id: session.user.id }, select: { passwordHash: true, passwordChangeRequired: true, role: true } });
    if (!account || !await compare(input.currentPassword, account.passwordHash)) throw new HttpError(403, "INVALID_CURRENT_PASSWORD");
    const validPassword = account.role === "RETAILER" ? retailerPassword.safeParse(input.newPassword).success : input.newPassword.length >= 16;
    if (!validPassword) throw new HttpError(400, "PASSWORD_TOO_SHORT");
    if (await compare(input.newPassword, account.passwordHash)) throw new HttpError(400, "PASSWORD_REUSE");
    const passwordHash = await hash(input.newPassword, 12);
    if (account.role === "RETAILER" && account.passwordChangeRequired) {
      await prisma.$transaction(async tx => {
        const [enrollment] = await tx.$queryRaw<{ storeId: string }[]>`SELECT e."storeId" FROM "ShopFieldEnrollment" e JOIN "RetailerStore" s ON s."id" = e."storeId" WHERE s."ownerId" = ${session.user.id} AND e."activatedAt" IS NULL AND e."activationExpires" > NOW() FOR UPDATE OF e`;
        if (!enrollment) throw new HttpError(403, "TEMPORARY_CREDENTIAL_EXPIRED");
        const changed = await tx.user.updateMany({ where: { id: session.user.id, passwordHash: account.passwordHash, passwordChangeRequired: true, role: "RETAILER" }, data: { passwordHash, passwordChangeRequired: false } });
        if (changed.count !== 1) throw new HttpError(409, "CREDENTIALS_CHANGED");
        const consumed = await tx.$executeRaw`UPDATE "ShopFieldEnrollment" SET "activatedAt" = NOW() WHERE "storeId" = ${enrollment.storeId} AND "activatedAt" IS NULL AND "activationExpires" > NOW()`;
        if (consumed !== 1) throw new HttpError(409, "CREDENTIALS_CHANGED");
      });
    } else {
      const changed = await prisma.user.updateMany({ where: { id: session.user.id, passwordHash: account.passwordHash }, data: { passwordHash, passwordChangeRequired: false } });
      if (changed.count !== 1) throw new HttpError(409, "CREDENTIALS_CHANGED");
    }
    // JWT credential version derives from passwordHash; previous sessions are revoked.
    return apiSuccess({ changed: true, signInAgain: true }, { request });
  } catch (error) { return apiError(error, request); }
}
