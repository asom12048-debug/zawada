import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { securityAudit } from "@/lib/security-audit";
import { z } from "zod";

const schema = z.object({ alertId: z.string().cuid() }).strict();

export async function POST(request: Request) {
  try {
    const session = await requireRole(["ACCOUNTANT", "ADMIN"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    }
    const { alertId } = schema.parse(await request.json());
    const alert = await prisma.cashAlert.findUnique({ where: { id: alertId }, select: { id: true, shiftId: true, isResolved: true } });
    if (!alert) throw new HttpError(404, "CASH_ALERT_NOT_FOUND");
    if (alert.isResolved) return apiSuccess({ alertId, reviewed: true, replayed: true }, { request });

    const updated = await prisma.cashAlert.updateMany({
      where: { id: alertId, isResolved: false },
      data: { isResolved: true, resolvedAt: new Date(), resolvedById: session.user.id },
    });
    if (updated.count === 0) {
      const current = await prisma.cashAlert.findUnique({ where: { id: alertId }, select: { isResolved: true } });
      if (!current) throw new HttpError(404, "CASH_ALERT_NOT_FOUND");
      if (!current.isResolved) throw new HttpError(409, "CASH_ALERT_REVIEW_CONFLICT");
    }
    securityAudit(request, { action: "CASH_ALERT_REVIEW", result: "SUCCESS", actorId: session.user.id, actorRole: session.user.role, resourceType: "CashAlert", resourceId: alertId, metadata: { shiftId: alert.shiftId } });
    return apiSuccess({ alertId, reviewed: true, replayed: updated.count === 0 }, { request });
  } catch (error) {
    return apiError(error, request);
  }
}
