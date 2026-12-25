import { PrismaClient, type Prisma } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { reserveOrderUnified } from "@/modules/inventory/application/unified-reservation";
import { createPrismaUnifiedTransactionRunner } from "@/modules/inventory/infrastructure/prisma-unified-transaction-runner";
import { PrismaIdempotentOrdersReservationAdapter } from "@/modules/inventory/infrastructure/prisma-idempotent-orders-reservation-adapter";

const [orderId, warehouseId, actorId, idempotencyKey] = process.argv.slice(2);
const connectionString = process.env.DATABASE_URL;
if (!connectionString || !orderId || !warehouseId || !actorId || !idempotencyKey) throw new Error("reservation crash worker configuration missing");
const commit = process.env.RESERVATION_CRASH_COMMIT === "true";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 4 }) });

function send(message: { type: string; message?: string }) {
  if (process.send) process.send(message);
}

function waitForParent() {
  return new Promise<void>(resolve => process.once("message", () => resolve()));
}

function holdAfterMovement(tx: Prisma.TransactionClient): Prisma.TransactionClient {
  return new Proxy(tx, {
    get(client, key, receiver) {
      const delegate = Reflect.get(client, key, receiver);
      if (key !== "stockMovement") return delegate;
      return new Proxy(delegate as object, {
        get(model, operation, modelReceiver) {
          const original = Reflect.get(model, operation, modelReceiver) as (...args: unknown[]) => Promise<unknown>;
          if (operation !== "createMany") return original;
          return async (...args: unknown[]) => {
            const result = await Reflect.apply(original, model, args);
            // Hold the real production transaction open after both movement rows
            // have been written. The parent restarts PostgreSQL before releasing it.
            send({ type: "prepared" });
            await waitForParent();
            throw new Error("injected process interruption after stockMovement.createMany");
          };
        },
      });
    },
  });
}

async function main() {
  try {
    const adapter = (tx: Prisma.TransactionClient) => new PrismaIdempotentOrdersReservationAdapter(commit ? tx : holdAfterMovement(tx));
    const runner = createPrismaUnifiedTransactionRunner<Prisma.TransactionClient>(prisma, adapter);
    const result = await reserveOrderUnified({ orderId, warehouseId, actorId, idempotencyKey }, runner);
    if (!commit) throw new Error("rollback worker unexpectedly completed reservation");
    send({ type: "committed", message: result.status });
    await new Promise<never>(() => {});
  } catch (error) {
    if (commit) {
      send({ type: "error", message: error instanceof Error ? error.message : String(error) });
      process.exitCode = 1;
    } else {
      send({ type: "failed", message: error instanceof Error ? error.message : String(error) });
    }
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main();
