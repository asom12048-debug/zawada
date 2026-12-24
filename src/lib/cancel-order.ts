import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { withTransactionRetry } from "@/lib/prisma-errors";

export type CancelOrderResult = "CANCELLED" | "ALREADY_CANCELLED" | "NOT_FOUND" | "NOT_CANCELLABLE" | "INVALID_REASON";

/**
 * Cancels an order that has not entered fulfillment. Orders holding reserved, picked or loaded
 * stock are refused. Redeemed reward credit is returned once and recorded as REFUNDED.
 * Callers must enforce ADMIN authorization.
 */
export async function cancelOrder(db: PrismaClient, input: { orderId: string; actorId: string; reason: string }): Promise<CancelOrderResult> {
  const reason = input.reason.trim();
  if (reason.length < 5 || reason.length > 300) return "INVALID_REASON";
  return withTransactionRetry(() => db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${input.orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({ where: { id: input.orderId }, select: { status: true, shiftId: true, retailerId: true, redeemedCashback: true, finalPayableCod: true, fulfillment: { select: { id: true } }, deliveryStop: { select: { id: true } } } });
    if (!order) return "NOT_FOUND";
    if (order.status === "POSTPONED_CLOSED") return "ALREADY_CANCELLED";
    if (order.status !== "PENDING_PROCUREMENT" || order.shiftId || order.fulfillment || order.deliveryStop) return "NOT_CANCELLABLE";
    await tx.order.update({ where: { id: input.orderId }, data: { status: "POSTPONED_CLOSED" } });
    if (order.redeemedCashback.gt(0)) {
      await tx.cashbackLedger.create({ data: { retailerId: order.retailerId, orderId: input.orderId, type: "REFUNDED", amount: order.redeemedCashback } });
      await tx.retailerStore.update({ where: { id: order.retailerId }, data: { cashbackBalance: { increment: order.redeemedCashback } } });
      // Redemption draws from the unlocked reward balance, so return it there as well.
      const restored = await tx.$executeRaw`UPDATE "RetailerRewardUnlock" SET "amount" = "amount" + ${order.redeemedCashback} WHERE "retailerId" = ${order.retailerId}`;
      if (restored !== 1) throw new Error("REWARD_UNLOCK_MISSING");
    }
    const before = JSON.stringify({ status: order.status, payable: order.finalPayableCod.toString() });
    const after = JSON.stringify({ status: "POSTPONED_CLOSED", refundedCashback: order.redeemedCashback.toString() });
    await tx.$executeRaw`INSERT INTO "AdminOrderCorrection" ("id", "orderId", "actorId", "reason", "before", "after") VALUES (${randomUUID()}, ${input.orderId}, ${input.actorId}, ${reason}, ${before}::jsonb, ${after}::jsonb)`;
    return "CANCELLED";
  }, { isolationLevel: "Serializable" }));
}
