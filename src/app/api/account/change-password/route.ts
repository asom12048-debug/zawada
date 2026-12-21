import { compare, hash } from "bcryptjs";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/auth";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

const schema = z.object({ currentPassword: z.string().min(1).max(1024), newPassword: z.string().min(16).max(128) }).strict();
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new HttpError(401, "UNAUTHORIZED");
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const input = schema.parse(await request.json());
    if (input.currentPassword === input.newPassword) throw new HttpError(400, "PASSWORD_REUSE");
    const account = await prisma.user.findUnique({ where: { id: session.user.id }, select: { passwordHash: true, passwordChangeRequired: true } });
    if (!account || !await compare(input.currentPassword, account.passwordHash)) throw new HttpError(403, "INVALID_CURRENT_PASSWORD");
    if (await compare(input.newPassword, account.passwordHash)) throw new HttpError(400, "PASSWORD_REUSE");
    const passwordHash = await hash(input.newPassword, 12);
    const changed = await prisma.user.updateMany({ where: { id: session.user.id, passwordHash: account.passwordHash }, data: { passwordHash, passwordChangeRequired: false } });
    if (changed.count !== 1) throw new HttpError(409, "CREDENTIALS_CHANGED");
    // JWT credential version is derived from passwordHash, so old sessions are revoked.
    return apiSuccess({ changed: true, signInAgain: true }, { request });
  } catch (error) { return apiError(error, request); }
}
