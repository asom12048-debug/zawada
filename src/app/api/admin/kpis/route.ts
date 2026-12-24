import { apiSuccess } from "@/lib/api-response";
import { apiError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  try {
    await requireRole(["ADMIN", "ACCOUNTANT"]);
    const [orders, shifts] = await Promise.all([
      prisma.order.aggregate({ where: { status: { not: "POSTPONED_CLOSED" } }, _sum: { finalPayableCod: true }, _count: true }),
      prisma.driverShift.aggregate({ where: { status: "OPEN" }, _sum: { currentCashInHand: true, totalCollectedCash: true } }),
    ]);
    return apiSuccess({ gmv: orders._sum.finalPayableCod?.toString() ?? "0", orders: orders._count, collected: shifts._sum.totalCollectedCash?.toString() ?? "0", cashInHand: shifts._sum.currentCashInHand?.toString() ?? "0" }, { request });
  } catch (error) {
    return apiError(error, request);
  }
}
