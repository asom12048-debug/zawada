import { z } from "zod";
import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { readBoundedJsonBody } from "@/lib/bounded-json-body";
import { assertPasswordMutationOrigin } from "@/lib/password-mutation-origin";
import { prisma } from "@/lib/prisma";
import { withTransactionRetry } from "@/lib/prisma-errors";
import { securityAudit } from "@/lib/security-audit";

export const dynamic = "force-dynamic";
const assignmentInput = z.object({
  accountantId: z.string().cuid(),
  retailerStoreIds: z.array(z.string().cuid()).max(500),
}).strict();

export async function GET(request: Request) {
  try {
    await requireRole(["ADMIN"]);
    const [accountants, stores, assignments] = await Promise.all([
      prisma.user.findMany({
        where: { role: "ACCOUNTANT" },
        select: { id: true, name: true, email: true, disabledAt: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: 200,
      }),
      prisma.retailerStore.findMany({
        select: { id: true, shopName: true, city: true, zone: true, isActive: true },
        orderBy: [{ shopName: "asc" }, { id: "asc" }],
        take: 500,
      }),
      prisma.accountantStoreAccess.findMany({
        select: { accountantId: true, retailerStoreId: true },
        orderBy: [{ accountantId: "asc" }, { retailerStoreId: "asc" }],
      }),
    ]);
    return apiSuccess({ accountants, stores, assignments }, { request });
  } catch (error) {
    return apiError(error, request);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireRole(["ADMIN"]);
    assertPasswordMutationOrigin(request);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    }
    const body = await readBoundedJsonBody(request, 32_768, "PAYLOAD_TOO_LARGE");
    if (!body.ok) throw new HttpError(body.status, body.code);
    const input = assignmentInput.parse(body.value);
    const uniqueStoreIds = [...new Set(input.retailerStoreIds)];
    if (uniqueStoreIds.length !== input.retailerStoreIds.length) throw new HttpError(400, "DUPLICATE_STORE_ASSIGNMENT");

    await withTransactionRetry(() => prisma.$transaction(async tx => {
      const accountant = await tx.user.findFirst({
        where: { id: input.accountantId, role: "ACCOUNTANT", disabledAt: null },
        select: { id: true },
      });
      if (!accountant) throw new HttpError(404, "ACTIVE_ACCOUNTANT_NOT_FOUND");
      if (uniqueStoreIds.length) {
        const count = await tx.retailerStore.count({ where: { id: { in: uniqueStoreIds } } });
        if (count !== uniqueStoreIds.length) throw new HttpError(400, "UNKNOWN_STORE_ASSIGNMENT");
      }
      await tx.accountantStoreAccess.deleteMany({ where: { accountantId: accountant.id } });
      if (uniqueStoreIds.length) {
        await tx.accountantStoreAccess.createMany({
          data: uniqueStoreIds.map(retailerStoreId => ({ accountantId: accountant.id, retailerStoreId })),
        });
      }
    }, { isolationLevel: "Serializable" }));

    securityAudit(request, {
      action: "ACCOUNTANT_STORE_ACCESS_REPLACED",
      result: "SUCCESS",
      actorId: session.user.id,
      actorRole: session.user.role,
      resourceType: "User",
      resourceId: input.accountantId,
      metadata: { assignedStoreCount: uniqueStoreIds.length },
    });
    return apiSuccess({ accountantId: input.accountantId, retailerStoreIds: uniqueStoreIds }, { request });
  } catch (error) {
    return apiError(error, request);
  }
}
