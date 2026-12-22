import { compare, hash } from "bcryptjs";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/auth";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError } from "@/lib/authorize";
import { assertPasswordMutationOrigin } from "@/lib/password-mutation-origin";
import { prisma } from "@/lib/prisma";
const schema = z.object({ currentPassword: z.string().min(1).max(1024), newPassword: z.string().min(16).max(128), confirmPassword: z.string().min(1).max(128) }).strict();
function strongPassword(password: string) {
  return Buffer.byteLength(password, "utf8") <= 72 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password);
}
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new HttpError(401, "UNAUTHORIZED");
    assertPasswordMutationOrigin(request);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const input = schema.parse(await request.json());
    if (input.newPassword !== input.confirmPassword) throw new HttpError(400, "PASSWORD_CONFIRMATION_MISMATCH");
    if (!strongPassword(input.newPassword)) throw new HttpError(400, "WEAK_PASSWORD");
    if (input.currentPassword === input.newPassword) throw new HttpError(400, "PASSWORD_REUSE");
    const account = await prisma.user.findUnique({ where: { id: session.user.id }, select: { passwordHash: true, passwordChangeRequired: true } });
    if (!account || !await compare(input.currentPassword, account.passwordHash)) throw new HttpError(403, "INVALID_CURRENT_PASSWORD");
    if (await compare(input.newPassword, account.passwordHash)) throw new HttpError(400, "PASSWORD_REUSE");
    const passwordHash = await hash(input.newPassword, 12);
    const changed = await prisma.user.updateMany({ where: { id: session.user.id, passwordHash: account.passwordHash }, data: { passwordHash, passwordChangeRequired: false } });
    if (changed.count !== 1) throw new HttpError(409, "CREDENTIALS_CHANGED");
    return apiSuccess({ changed: true, signInAgain: true }, { request });
  } catch (error) { return apiError(error, request); }
}
