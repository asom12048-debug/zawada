import { apiSuccess } from "@/lib/api-response";
import { apiError, requireRole } from "@/lib/authorize";
import { D } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { unlockedReward } from "@/lib/reward-unlock";
import { businessDateKey, previousBusinessDateKey, startOfBusinessDateKey, startOfBusinessDay } from "@/lib/business-calendar";
import { NON_PURCHASING_ORDER_STATUSES } from "@/lib/order-reporting";

export async function GET(request: Request) {
  try {
    const session = await requireRole(["RETAILER"]);
    const store = await prisma.retailerStore.findUniqueOrThrow({ where: { ownerId: session.user.id }, select: { id: true, dailyOrderLimit: true, maxDailySpend: true } });
    let earliestActivityDay = businessDateKey(new Date());
    for (let index = 0; index < 29; index += 1) earliestActivityDay = previousBusinessDateKey(earliestActivityDay);
    const [orders, today, wallet, activityDays] = await Promise.all([
      prisma.order.findMany({ where: { retailerId: store.id, status: { notIn: [...NON_PURCHASING_ORDER_STATUSES] } }, select: { id: true, createdAt: true, items: { select: { productId: true, quantity: true, product: { select: { name: true, unitSize: true, isActive: true } } } } }, orderBy: { createdAt: "desc" }, take: 8 }),
      prisma.order.aggregate({ where: { retailerId: store.id, status: { notIn: [...NON_PURCHASING_ORDER_STATUSES] }, createdAt: { gte: startOfBusinessDay() } }, _sum: { finalPayableCod: true }, _count: true }),
      unlockedReward(store.id),
      prisma.$queryRaw<{ day: string }[]>`
        SELECT DISTINCT to_char(("createdAt" AT TIME ZONE 'Asia/Hebron')::date, 'YYYY-MM-DD') AS day
        FROM "Order"
        WHERE "retailerId" = ${store.id} AND "createdAt" >= ${startOfBusinessDateKey(earliestActivityDay)}
      `,
    ]);
    const quantityByProduct = new Map<string, { id: string; name: string; qty: number; unitSize: string }>();
    for (const order of orders) for (const item of order.items) { if (!item.product.isActive) continue; const current = quantityByProduct.get(item.productId) ?? { id: item.productId, name: item.product.name, unitSize: item.product.unitSize, qty: 0 }; current.qty += item.quantity; quantityByProduct.set(item.productId, current); }
    const activeDays = new Set(activityDays.map(row => row.day));
    let streak = 0;
    let cursor = businessDateKey(new Date());
    for (let index = 0; index < 30; index += 1) {
      if (!activeDays.has(cursor)) break;
      streak += 1;
      cursor = previousBusinessDateKey(cursor);
    }
    const todaySpend = D(today._sum.finalPayableCod ?? 0); const remaining = D(store.maxDailySpend).minus(todaySpend);
    return apiSuccess({ wallet: wallet.toString(), streak, todayOrders: today._count, dailyOrderLimit: store.dailyOrderLimit, todaySpend: todaySpend.toString(), maxDailySpend: store.maxDailySpend.toString(), remainingDailySpend: remaining.isPositive() ? remaining.toString() : "0", recommendations: [...quantityByProduct.values()].sort((a,b) => b.qty-a.qty).slice(0,4), lastOrderId: orders[0]?.id ?? null, message: orders.length ? "اقتراحات مبنية على مشتريات متجرك السابقة، ويمكن تعديلها قبل التأكيد." : "ابدأ بطلب صغير يناسب حركة متجرك، ويمكنك تعديل السلة بالكامل." }, { request });
  } catch (error) { return apiError(error, request); }
}
