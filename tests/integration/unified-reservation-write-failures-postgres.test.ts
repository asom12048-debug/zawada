import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { Prisma, PrismaClient } from '@/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { withTransactionRetry } from '@/lib/prisma-errors';
import { reserveOrderUnified } from '../../src/modules/inventory/application/unified-reservation';
import { PrismaOrdersReservationAdapter } from '../../src/modules/inventory/infrastructure/prisma-orders-reservation-adapter';

const enabled = process.env.RUN_DB_TESTS === 'true';
function dedicatedUrl(): string {
  const value = new URL(process.env.DATABASE_URL ?? '');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(value.hostname) || !/^\/[a-z0-9_]+_test$/i.test(value.pathname)) throw new Error('Dedicated local PostgreSQL _test database required');
  return value.href;
}
const db = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: dedicatedUrl(), max: 8 }) }) : undefined;
const suite = enabled ? describe : describe.skip;

// Fail AFTER the SQL write completes, so the database must roll back real changes.
const stages = [
  'orderFulfillment.create',
  'stockBalance.updateMany',
  'stockBalance.atomicUpsert',
  'fulfillmentAllocation.create',
  'stockMovement.createMany',
  'orderFulfillment.update',
] as const;

type Stage = typeof stages[number];
function injectAfterWrite(tx: Prisma.TransactionClient, target: Stage): Prisma.TransactionClient {
  // incrementStockBalance now executes one transaction-scoped SQL upsert rather
  // than Prisma stockBalance.create. Inject after that real SQL write so this
  // regression continues to prove PostgreSQL rolls the write back.
  if (target === 'stockBalance.atomicUpsert') {
    return new Proxy(tx, {
      get(client, key, receiver) {
        const original = Reflect.get(client, key, receiver);
        if (key !== '$queryRaw') return original;
        return async (...args: unknown[]) => {
          await Reflect.apply(original as (...args: unknown[]) => Promise<unknown>, client, args);
          throw new Error(`injected failure after ${target}`);
        };
      },
    });
  }

  const [modelName, methodName] = target.split('.') as [keyof Prisma.TransactionClient, string];
  return new Proxy(tx, {
    get(client, key, receiver) {
      const model = Reflect.get(client, key, receiver) as object;
      if (key !== modelName) return model;
      return new Proxy(model, {
        get(delegate, operation, delegateReceiver) {
          const original = Reflect.get(delegate, operation, delegateReceiver) as (...args: unknown[]) => Promise<unknown>;
          if (operation !== methodName) return original;
          return async (...args: unknown[]) => {
            await Reflect.apply(original, delegate, args);
            throw new Error(`injected failure after ${target}`);
          };
        },
      });
    },
  });
}

suite('unified reservation atomic rollback after every write stage (real PostgreSQL)', () => {
  afterAll(async () => { await db?.$disconnect(); });
  it.each(stages)('rolls back all writes after %s', async stage => {
    const client = db!;
    const tag = randomUUID();
    const actor = await client.user.create({ data: { role: 'ADMIN', name: 'Test actor', email: `${tag}@test.invalid`, passwordHash: 'fixture-only' } });
    const retailer = await client.user.create({ data: { role: 'RETAILER', name: 'Test retailer', email: `r-${tag}@test.invalid`, passwordHash: 'fixture-only' } });
    const store = await client.retailerStore.create({ data: { ownerId: retailer.id, shopName: 'Test', city: 'Test', zone: 'Test' } });
    const supplier = await client.supplier.create({ data: { name: tag } });
    const product = await client.product.create({ data: { sku: tag, name: 'Test product', category: 'Test', unitSize: 'Unit', supplierId: supplier.id, wholesalePrice: 1 } });
    const warehouse = await client.warehouse.create({ data: { code: tag, name: 'Test warehouse', city: 'Test' } });
    const location = await client.warehouseLocation.create({ data: { warehouseId: warehouse.id, code: 'PICK', name: 'Pick', type: 'PICKING' } });
    await client.stockBalance.create({ data: { warehouseId: warehouse.id, locationId: location.id, productId: product.id, bucket: 'AVAILABLE', quantity: 5 } });
    const order = await client.order.create({ data: { idempotencyKey: randomUUID(), retailerId: store.id, subtotalAmount: 4, totalDiscountSaved: 0, totalCashbackEarned: 0, redeemedCashback: 0, finalPayableCod: 4, items: { create: { productId: product.id, quantity: 4, unitWholesalePrice: 1, appliedDiscountPct: 0, unitNetPrice: 1, cashbackPct: 0, earnedCashbackAmount: 0 } } } });
    try {
      const runner = {
        // Retry the *entire* transaction only for P2034, as the production runner does.
        // The injected non-retryable error must still propagate and prove rollback.
        serializable: <T>(work: (adapter: PrismaOrdersReservationAdapter) => Promise<T>): Promise<T> => withTransactionRetry(
          () => client.$transaction(
            tx => work(new PrismaOrdersReservationAdapter(injectAfterWrite(tx, stage))),
            { isolationLevel: 'Serializable' },
          ),
          { maxAttempts: 5, baseDelayMs: 50, jitterMs: 50 },
        ),
      };
      await expect(reserveOrderUnified({ orderId: order.id, warehouseId: warehouse.id, actorId: actor.id, idempotencyKey: randomUUID() }, runner)).rejects.toThrow(`injected failure after ${stage}`);
      expect(await client.orderFulfillment.count({ where: { orderId: order.id } })).toBe(0);
      expect(await client.fulfillmentAllocation.count({ where: { orderItemId: { in: (await client.orderItem.findMany({ where: { orderId: order.id }, select: { id: true } })).map(item => item.id) } } })).toBe(0);
      expect(await client.stockMovement.count({ where: { warehouseId: warehouse.id } })).toBe(0);
      const balances = await client.stockBalance.findMany({ where: { warehouseId: warehouse.id }, select: { bucket: true, quantity: true, version: true } });
      expect(balances).toEqual([{ bucket: 'AVAILABLE', quantity: 5, version: 0 }]);
    } finally {
      await client.stockMovement.deleteMany({ where: { warehouseId: warehouse.id } });
      await client.fulfillmentAllocation.deleteMany({ where: { fulfillment: { orderId: order.id } } });
      await client.orderFulfillment.deleteMany({ where: { orderId: order.id } });
      await client.orderItem.deleteMany({ where: { orderId: order.id } });
      await client.order.delete({ where: { id: order.id } });
      await client.stockBalance.deleteMany({ where: { warehouseId: warehouse.id } });
      await client.warehouseLocation.deleteMany({ where: { warehouseId: warehouse.id } });
      await client.warehouse.delete({ where: { id: warehouse.id } });
      await client.product.delete({ where: { id: product.id } });
      await client.supplier.delete({ where: { id: supplier.id } });
      await client.retailerStore.delete({ where: { ownerId: retailer.id } });
      await client.user.deleteMany({ where: { id: { in: [actor.id, retailer.id] } } });
    }
  }, 60000);
});
