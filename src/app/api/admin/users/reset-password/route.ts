import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { z } from "zod";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

const inputSchema = z.object({ userId: z.string().min(1).max(128) }).strict();

/** ADMIN-only recovery. The generated credential is returned once and never persisted in plaintext. */
export async function POST(request: Request) {
  try {
    const session = await requireRole(["ADMIN"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const { userId } = inputSchema.parse(await request.json());
    if (userId === session.user.id) throw new HttpError(403, "SELF_RESET_FORBIDDEN");
    // Recheck the actor's current database role: an old JWT must not retain admin powers.
    const actor = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
    if (actor?.role !== "ADMIN") throw new HttpError(403, "FORBIDDEN");
    const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!target) throw new HttpError(404, "USER_NOT_FOUND");
    const temporaryPassword = randomBytes(24).toString("base64url");
    const passwordHash = await hash(temporaryPassword, 12);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash, passwordChangeRequired: true } });
    // Credential-version validation derives from passwordHash, invalidating older JWTs.
    console.info("ADMIN_PASSWORD_RESET", { actorId: session.user.id, targetId: userId, outcome: "success" });
    return apiSuccess({ temporaryPassword, passwordChangeRequired: true }, { request, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // Do not log request bodies or generated credentials.
    return apiError(error, request);
  }
}
