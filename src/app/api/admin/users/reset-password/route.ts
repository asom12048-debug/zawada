import { randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { z } from "zod";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { assertPasswordMutationOrigin } from "@/lib/password-mutation-origin";
import { prisma } from "@/lib/prisma";

const inputSchema = z.object({ userId: z.string().min(1).max(128) }).strict();
const limited = new Error("PASSWORD_RESET_RATE_LIMIT");
const conflict = new Error("PASSWORD_RESET_CONFLICT");
type Denial = "CONFLICT" | "RATE_LIMITED" | "SELF_RESET_FORBIDDEN" | "USER_NOT_FOUND" | "ACTOR_REVOKED";

async function recordDenial(actorId: string, targetId: string, outcome: Denial, requestId: string) {
  // A rejected transaction rolls back its own writes, so log the denial separately.
  await prisma.$executeRaw`
    INSERT INTO "AdminPasswordResetAudit" ("id", "actorId", "targetId", "operation", "outcome", "requestId")
    VALUES (${randomUUID()}, ${actorId}, ${targetId}, 'ADMIN_PASSWORD_RESET', ${outcome}, ${requestId})
  `;
}

export async function POST(request: Request) {
  let auditContext: { actorId: string; targetId: string; requestId: string } | undefined;
  try {
    const session = await requireRole(["ADMIN"]);
    assertPasswordMutationOrigin(request);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const { userId } = inputSchema.parse(await request.json());
    const requestId = randomUUID();
    auditContext = { actorId: session.user.id, targetId: userId, requestId };
    if (userId === session.user.id) throw new HttpError(403, "SELF_RESET_FORBIDDEN");
    const actor = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
    if (actor?.role !== "ADMIN") throw new HttpError(403, "FORBIDDEN");
    const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, passwordHash: true } });
    if (!target) throw new HttpError(404, "USER_NOT_FOUND");
    const temporaryPassword = randomBytes(24).toString("base64url");
    const passwordHash = await hash(temporaryPassword, 12);
    await prisma.$transaction(async tx => {
      for (const [scope, subjectId, maximum] of [["ACTOR", session.user.id, 5], ["TARGET", userId, 3]] as const) {
        const changed = await tx.$executeRaw`
          INSERT INTO "AdminPasswordResetLimit" AS l ("scope", "subjectId", "windowStart", "count")
          VALUES (${scope}, ${subjectId}, NOW(), 1)
          ON CONFLICT ("scope", "subjectId") DO UPDATE SET
            "count" = CASE WHEN l."windowStart" <= NOW() - INTERVAL '1 hour' THEN 1 ELSE l."count" + 1 END,
            "windowStart" = CASE WHEN l."windowStart" <= NOW() - INTERVAL '1 hour' THEN NOW() ELSE l."windowStart" END
          WHERE l."windowStart" <= NOW() - INTERVAL '1 hour' OR l."count" < ${maximum}
        `;
        if (changed !== 1) throw limited;
      }
      const updated = await tx.user.updateMany({ where: { id: userId, passwordHash: target.passwordHash }, data: { passwordHash, passwordChangeRequired: true } });
      if (updated.count !== 1) throw conflict;
      await tx.$executeRaw`
        INSERT INTO "AdminPasswordResetAudit" ("id", "actorId", "targetId", "operation", "outcome", "requestId")
        VALUES (${randomUUID()}, ${session.user.id}, ${userId}, 'ADMIN_PASSWORD_RESET', 'SUCCESS', ${requestId})
      `;
    });
    return apiSuccess({ temporaryPassword, passwordChangeRequired: true }, { request });
  } catch (error) {
    const outcome: Denial | undefined = error === limited ? "RATE_LIMITED" : error === conflict ? "CONFLICT" : error instanceof HttpError && error.message === "SELF_RESET_FORBIDDEN" ? "SELF_RESET_FORBIDDEN" : error instanceof HttpError && error.message === "USER_NOT_FOUND" ? "USER_NOT_FOUND" : error instanceof HttpError && error.message === "FORBIDDEN" ? "ACTOR_REVOKED" : undefined;
    if (outcome && auditContext) {
      try {
        await recordDenial(auditContext.actorId, auditContext.targetId, outcome, auditContext.requestId);
      } catch (auditError) {
        console.error("Password reset denial audit failed", auditError);
        return apiError(new HttpError(500, "AUDIT_UNAVAILABLE"), request);
      }
    }
    if (error === limited) return apiError(new HttpError(429, "RATE_LIMITED"), request);
    if (error === conflict) return apiError(new HttpError(409, "CREDENTIAL_CHANGED_RETRY_REQUIRED"), request);
    return apiError(error, request);
  }
}
