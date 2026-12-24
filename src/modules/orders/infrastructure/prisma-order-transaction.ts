import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { unlockedReward } from "@/lib/reward-unlock";
import { NON_PURCHASING_ORDER_STATUSES } from "@/lib/order-reporting";
import { withTransactionRetry } from "@/lib/prisma-errors";
import type { NewOrderRecord, OrderTransaction, OrderTransactionRunner } from "../application/order-transaction-port";
import { orderSelect, type SafeOrder } from "./order-record";

/** Adapter uses the transaction client exclusively; it never commits partial work. */
export const prismaOrderTransactionRunner: OrderTransactionRunner<SafeOrder> = {
  async withTransaction<TResult>(work: (transaction: OrderTransaction<SafeOrder>) => Promise<TResult>): Promise<TResult> {
    return withTransactionRetry(() => prisma.$transaction(async tx => {
      const scoped: OrderTransaction<SafeOrder> = {
        async findStoreByOwner(ownerId) {
          const store = await tx.retailerStore.findUnique({ where: { ownerId } });
          return store ? { id: store.id, isActive: store.isActive, dailyOrderLimit: store.dailyOrderLimit, orderCooldownMinutes: store.orderCooldownMinutes, maxDailySpend: store.maxDailySpend.toString(), cashbackBalance: store.cashbackBalance.toString() } : null;
        },
        findOrderByKey(key) { return tx.order.findUnique({ where: { idempotencyKey: key }, select: orderSelect }); },
        async findOriginalIntent(orderId) {
          const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { id: true, retailerId: true, redeemCashbackRequested: true, items: { select: { productId: true, quantity: true } } } });
          return order;
        },
        async getActivity(retailerId, dayStart) {
          const [today, last] = await Promise.all([
            tx.order.aggregate({ where: { retailerId, status: { notIn: [...NON_PURCHASING_ORDER_STATUSES] }, createdAt: { gte: dayStart } }, _count: true, _sum: { finalPayableCod: true } }),
            tx.order.findFirst({ where: { retailerId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
          ]);
          return { dailyCount: today._count, dailyPayable: (today._sum.finalPayableCod ?? 0).toString(), lastOrderAt: last?.createdAt ?? null };
        },
        async findActiveProducts(productIds) {
          const products = await tx.product.findMany({ where: { id: { in: [...productIds] }, isActive: true }, select: { id: true, wholesalePrice: true, discountPercentage: true, cashbackPercentage: true } });
          return products.map(p => ({ id: p.id, wholesalePrice: p.wholesalePrice.toString(), discountPercentage: p.discountPercentage.toString(), cashbackPercentage: p.cashbackPercentage.toString() }));
        },
        async getUnlockedReward(retailerId) { return (await unlockedReward(retailerId, tx)).toString(); },
        insertOrder(record: NewOrderRecord) {
          return tx.order.create({ data: {
            idempotencyKey: record.idempotencyKey, redeemCashbackRequested: record.redeemCashbackRequested, retailerId: record.retailerId,
            subtotalAmount: record.subtotalAmount, totalDiscountSaved: record.totalDiscountSaved, totalCashbackEarned: record.totalCashbackEarned,
            redeemedCashback: record.redeemedCashback, finalPayableCod: record.finalPayableCod,
            items: { createMany: { data: record.items.map(item => ({ ...item })) } },
          }, select: orderSelect });
        },
        async redeemReward(retailerId, orderId, amount) {
          const debit = new Prisma.Decimal(amount);
          const changed = await tx.$executeRaw`UPDATE "RetailerRewardUnlock" SET "amount" = "amount" - ${debit} WHERE "retailerId" = ${retailerId} AND "amount" >= ${debit}`;
          if (changed !== 1) return false;
          await tx.retailerStore.update({ where: { id: retailerId }, data: { cashbackBalance: { decrement: debit } } });
          await tx.cashbackLedger.create({ data: { retailerId, orderId, type: "REDEEMED", amount: debit } });
          return true;
        },
      };
      return work(scoped);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  },
};
