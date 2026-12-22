import type { z } from "zod";
import { createOrderRequestSchema } from "@/contracts/api";
import { assertOrderEligibility, assertReplayIntent, OrderCreationPolicyError } from "./order-creation-policy";
import { OrderUseCaseError } from "./order-errors";
import type { OrderRepository } from "./order-repository-port";
import type { OrderTransactionRunner } from "./order-transaction-port";
import { exceedsDailySpend } from "../domain/order-limits";
import { startOfBusinessDay } from "@/lib/business-calendar";
import { priceOrder, type PricingArithmetic, type PricingDecimal } from "../domain/order-pricing";

export type CreateOrderInput = z.infer<typeof createOrderRequestSchema>;
export interface OrderDecimal<T> extends PricingDecimal<T> {
  lt(value: T): boolean;
  lte(value: T | number): boolean;
  gt(value: T | number): boolean;
}
export type OrderArithmetic<T extends OrderDecimal<T>> = PricingArithmetic<T>;

/** One transaction-scoped use case; arithmetic is injected by the composition root. */
export function createOrderService<TOrder extends { id: string }, T extends OrderDecimal<T>>(
  repository: OrderRepository<TOrder>, runner: OrderTransactionRunner<TOrder>, arithmetic: OrderArithmetic<T>,
) {
  const D = arithmetic.decimal;
  return {
    async createOrder(ownerId: string, input: CreateOrderInput) {
      return runner.withTransaction(async tx => {
        const store = await tx.findStoreByOwner(ownerId);
        if (!store?.isActive) throw new OrderUseCaseError("RETAILER_STORE_INACTIVE");
        const existing = await tx.findOrderByKey(input.idempotencyKey);
        if (existing) {
          const intent = await tx.findOriginalIntent(existing.id);
          assertReplayIntent(
            { retailerId: intent.retailerId, redeemCashback: intent.redeemCashbackRequested, items: intent.items },
            { retailerId: store.id, redeemCashback: input.redeemCashback, items: input.items },
          );
          return { order: existing, replayed: true as const };
        }
        const now = new Date();
        const dayStart = startOfBusinessDay(now);
        const activity = await tx.getActivity(store.id, dayStart);
        assertOrderEligibility({ dailyCount: activity.dailyCount, dailyLimit: store.dailyOrderLimit, lastOrderAt: activity.lastOrderAt, cooldownMinutes: store.orderCooldownMinutes, now, items: input.items });
        const ids = [...new Set(input.items.map(item => item.productId))];
        const products = await tx.findActiveProducts(ids);
        if (products.length !== ids.length) throw new OrderUseCaseError("INVALID_PRODUCT");
        const { lines, subtotal, saved, earned } = priceOrder(input.items, products, arithmetic);
        const available = input.redeemCashback ? D(await tx.getUnlockedReward(store.id)) : D(0);
        if (input.redeemCashback && available.lte(0)) throw new OrderUseCaseError("REWARD_NOT_UNLOCKED");
        const reward = [available, D(store.cashbackBalance), subtotal].reduce((min, value) => value.lt(min) ? value : min);
        const finalPayable = arithmetic.money(subtotal.sub(reward));
        if (exceedsDailySpend(D(activity.dailyPayable), finalPayable, D(store.maxDailySpend))) throw new OrderUseCaseError("DAILY_SPEND_LIMIT_EXCEEDED");
        const created = await tx.insertOrder({
          idempotencyKey: input.idempotencyKey, redeemCashbackRequested: input.redeemCashback, retailerId: store.id,
          subtotalAmount: subtotal.toString(), totalDiscountSaved: saved.toString(), totalCashbackEarned: earned.toString(),
          redeemedCashback: reward.toDecimalPlaces(4).toString(), finalPayableCod: finalPayable.toString(),
          items: lines.map(line => ({ productId: line.productId, quantity: line.quantity, unitWholesalePrice: D(line.unitWholesalePrice).toString(), appliedDiscountPct: D(line.appliedDiscountPct).toString(), unitNetPrice: line.unitNetPrice.toString(), cashbackPct: D(line.cashbackPct).toString(), earnedCashbackAmount: line.earnedCashbackAmount.toString() })),
        });
        if (reward.gt(0) && !await tx.redeemReward(store.id, created.id, reward.toString())) {
          throw new OrderUseCaseError("REWARD_BALANCE_CHANGED");
        }
        return { order: created, replayed: false as const };
      });
    },
    listOrders(role: "RETAILER" | "ADMIN", ownerId: string) { return repository.list(role, ownerId); },
  };
}

export { OrderCreationPolicyError };
