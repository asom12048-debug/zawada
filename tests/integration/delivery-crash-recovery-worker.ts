import { randomUUID } from "node:crypto";
import { Client } from "pg";

const [orderId, driverId, amountText, idempotencyKey] = process.argv.slice(2);
const amount = Number(amountText);
const client = new Client({ connectionString: process.env.DATABASE_URL });

try {
  await client.connect();
  await client.query("BEGIN");
  const order = await client.query(
    'SELECT "shiftId", "status", "finalPayableCod" FROM "Order" WHERE "id" = $1 FOR UPDATE',
    [orderId],
  );
  if (order.rowCount !== 1 || order.rows[0].status !== "LOADED_ON_VEHICLE" || !order.rows[0].shiftId || Number(order.rows[0].finalPayableCod) !== amount) {
    throw new Error("DELIVERY_FIXTURE_INVALID");
  }
  const shift = await client.query(
    'SELECT "driverId", "status" FROM "DriverShift" WHERE "id" = $1 FOR UPDATE',
    [order.rows[0].shiftId],
  );
  if (shift.rowCount !== 1 || shift.rows[0].driverId !== driverId || shift.rows[0].status !== "OPEN") {
    throw new Error("DELIVERY_SHIFT_INVALID");
  }

  const deliveredAt = new Date();
  await client.query(
    'UPDATE "Order" SET "status" = \'DELIVERED_PAID\', "deliveredAt" = $2, "updatedAt" = $2 WHERE "id" = $1',
    [orderId, deliveredAt],
  );
  await client.query(
    'UPDATE "DriverShift" SET "totalCollectedCash" = "totalCollectedCash" + $2, "currentCashInHand" = "currentCashInHand" + $2 WHERE "id" = $1',
    [order.rows[0].shiftId, amount],
  );
  await client.query(
    'INSERT INTO "CashTransaction" ("id", "shiftId", "type", "amount", "idempotencyKey", "notes", "createdAt") VALUES ($1,$2,\'DELIVERY_COLLECTION\',$3,$4,$5,$6)',
    [randomUUID(), order.rows[0].shiftId, amount, "delivery:" + idempotencyKey, "order:" + orderId, deliveredAt],
  );

  if (process.env.CRASH_DELIVERY_COMMIT === "true") {
    await client.query("COMMIT");
    process.send?.({ type: "committed" });
  } else {
    process.send?.({ type: "prepared" });
  }
  await new Promise(() => {});
} catch (error) {
  process.send?.({ type: "error", message: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
} finally {
  if (process.exitCode) await client.end().catch(() => {});
}
