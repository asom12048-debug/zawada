import { hash } from "bcryptjs";
import { z } from "zod";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { assertPasswordMutationOrigin } from "@/lib/password-mutation-origin";
import { withTransactionRetry } from "@/lib/prisma-errors";

const staffInput = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().min(2).max(100),
  role: z.enum(["ACCOUNTANT", "DRIVER"]),
  temporaryPassword: z.string().min(16).max(128),
}).strict();

export async function GET(request: Request) {
  try {
    await requireRole(["ADMIN"]);
    const staff = await prisma.user.findMany({ where: { role: { in: ["ACCOUNTANT", "DRIVER"] } }, select: { id: true, email: true, name: true, role: true, passwordChangeRequired: true, createdAt: true, disabledAt: true }, orderBy: { createdAt: "desc" }, take: 100 });
    return apiSuccess(staff, { request });
  } catch (error) { return apiError(error, request); }
}

export async function POST(request: Request) {
  try {
    await requireRole(["ADMIN"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const input = staffInput.parse(await request.json());
    const passwordHash = await hash(input.temporaryPassword, 12);
    const user = await prisma.user.create({ data: { email: input.email, name: input.name, role: input.role, passwordHash, passwordChangeRequired: true }, select: { id: true, email: true, name: true, role: true, passwordChangeRequired: true } });
    return apiSuccess(user, { request, status: 201 });
  } catch (error) { return apiError(error, request); }
}

const statusInput = z.object({ userId: z.string().cuid(), disabled: z.boolean() }).strict();

/** Disables or re-enables a staff login. A driver holding custody cannot be disabled. */
export async function PATCH(request: Request) {
  try {
    const session = await requireRole(["ADMIN"]);
    assertPasswordMutationOrigin(request);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const { userId, disabled } = statusInput.parse(await request.json());
    const changed = await withTransactionRetry(() => prisma.$transaction(async tx => {
      // This is the same User-row lock used by driver loading and shift assignment.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
      const target = await tx.user.findFirst({
        where: { id: userId, role: { in: ["ACCOUNTANT", "DRIVER"] } },
        select: { role: true, disabledAt: true },
      });
      if (!target) throw new HttpError(404, "USER_NOT_FOUND");
      if (Boolean(target.disabledAt) === disabled) return false;
      if (disabled && target.role === "DRIVER") {
        const openShifts = await tx.driverShift.count({ where: { driverId: userId, status: "OPEN" } });
        const activeRuns = await tx.deliveryRun.count({ where: { driverId: userId, status: { not: "CLOSED" } } });
        if (openShifts || activeRuns) throw new HttpError(409, "DRIVER_HAS_OPEN_CUSTODY");
      }
      const resultingDisabledAt = disabled ? new Date() : null;
      await tx.user.update({ where: { id: userId }, data: { disabledAt: resultingDisabledAt } });
      await tx.staffStatusAudit.create({
        data: {
          actorId: session.user.id,
          targetUserId: userId,
          action: disabled ? "DISABLE" : "REACTIVATE",
          previousDisabledAt: target.disabledAt,
          resultingDisabledAt,
        },
      });
      return true;
    }, { isolationLevel: "Serializable" }));
    return apiSuccess({ userId, disabled, changed }, { request });
  } catch (error) { return apiError(error, request); }
}
