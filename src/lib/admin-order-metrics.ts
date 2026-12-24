import { prisma } from "@/lib/prisma";
import { NON_PURCHASING_ORDER_STATUSES } from "@/lib/order-reporting";

/** Shared source for the admin dashboard and KPI API order totals. */
export function loadAdminOrderMetrics() {
  return prisma.order.aggregate({
    where: { status: { notIn: [...NON_PURCHASING_ORDER_STATUSES] } },
    _sum: { finalPayableCod: true },
    _count: true,
  });
}
