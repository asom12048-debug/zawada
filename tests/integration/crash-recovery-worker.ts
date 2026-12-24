import { Client } from "pg";
import { randomUUID } from "node:crypto";

const [mode, resourceId, actorId, amountText, idempotencyKey] = process.argv.slice(2);
const amount = Number(amountText);
const client = new Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await client.query("BEGIN");
  if (mode === "stock") {
    const result = await client.query('SELECT "warehouseId", "locationId", "productId", "lotId", "bucket", "quantity" FROM "StockBalance" WHERE "id" = $1 FOR UPDATE', [resourceId]);
    if (result.rowCount !== 1) throw new Error("STOCK_FIXTURE_NOT_FOUND");
    const before = Number(result.rows[0].quantity);
    const after = before - amount;
    if (after < 0) throw new Error("NEGATIVE_STOCK_FIXTURE");
    await client.query('UPDATE "StockBalance" SET "quantity" = $2, "version" = "version" + 1, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $1', [resourceId, after]);
    await client.query(
      'INSERT INTO "StockMovement" ("id","warehouseId","locationId","productId","lotId","type","bucket","quantity","balanceBefore","balanceAfter","referenceType","referenceId","idempotencyKey","actorId","reason") VALUES ($1,$2,$3,$4,$5,\'RESERVATION\',$6,$7,$8,$9,\'ORDER\',$10,$11,$12,\'Crash recovery fault injection\')',
      [randomUUID(), result.rows[0].warehouseId, result.rows[0].locationId, result.rows[0].productId, result.rows[0].lotId, result.rows[0].bucket, -amount, before, after, "crash-" + resourceId, idempotencyKey, actorId],
    );
  } else if (mode === "settlement") {
    const result = await client.query('SELECT "currentCashInHand", "status" FROM "DriverShift" WHERE "id" = $1 FOR UPDATE', [resourceId]);
    if (result.rowCount !== 1 || result.rows[0].status !== "OPEN" || Number(result.rows[0].currentCashInHand) !== amount) throw new Error("SHIFT_FIXTURE_INVALID");
    await client.query('UPDATE "DriverShift" SET "currentCashInHand" = 0, "cashHandedToAccountant" = $2, "varianceAmount" = 0, "status" = \'ZEROED_OUT\', "closedAt" = CURRENT_TIMESTAMP WHERE "id" = $1', [resourceId, amount]);
    const movementId = randomUUID();
    await client.query('INSERT INTO "CashTransaction" ("id","shiftId","type","amount","idempotencyKey","createdAt") VALUES ($1,$2,\'CASH_TO_ACCOUNTANT\',$3,$4,CURRENT_TIMESTAMP)', [movementId, resourceId, amount, idempotencyKey]);
    await client.query('INSERT INTO "AccountingAudit" ("action","movementId","resourceId","actorId","actorRole","amount","beforeAmount","afterAmount") VALUES (\'SHIFT_SETTLED\',$1,$2,$3,\'ACCOUNTANT\',$4,$4,0)', [movementId, resourceId, actorId, amount]);
  } else {
    throw new Error("UNKNOWN_FAULT_INJECTION_MODE");
  }
  if (process.env.CRASH_WORKER_COMMIT === "true") {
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
