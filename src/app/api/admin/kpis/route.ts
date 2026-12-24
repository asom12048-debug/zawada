import { apiSuccess } from "@/lib/api-response";
import { apiError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { loadAdminOrderMetrics } from "@/lib/admin-order-metrics";

export async function GET(request: Request) {
  try {
    await requireRole(["ADMIN", "ACCOUNTANT"]);
    const [orders, shifts] = await Promise.all([
      loadAdminOrderMetrics(),
      prisma.driverShift.aggregate({ where: { status: "OPEN" }, _sum: { currentCashInHand: true, totalCollectedCash: true } }),
    ]);
    return apiSuccess({ gmv: orders._sum.finalPayableCod?.toString() ?? "0", orders: orders._count, collected: shifts._sum.totalCollectedCash?.toString() ?? "0", cashInHand: shifts._sum.currentCashInHand?.toString() ?? "0" }, { request });
  } catch (error) {
    return apiError(error, request);
  }
}
