import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { withTransactionRetry } from "@/lib/prisma-errors";

const route = readFileSync("src/app/api/accountant/zero-out-shift/route.ts", "utf8");

describe("shift settlement retry regression", () => {
  it("retries the whole Serializable settlement including idempotency and audit", () => {
    const start = route.indexOf("withTransactionRetry(() => prisma.$transaction(async tx => {");
    const replay = route.indexOf("tx.cashTransaction.findUnique(");
    const update = route.indexOf("tx.driverShift.updateMany(");
    const movement = route.indexOf("tx.cashTransaction.create(");
    const audit = route.indexOf('INSERT INTO "AccountingAudit"');
    const end = route.indexOf('}, { isolationLevel: "Serializable" }));');
    expect(start).toBeGreaterThan(-1);
    expect(replay).toBeGreaterThan(start);
    expect(update).toBeGreaterThan(replay);
    expect(movement).toBeGreaterThan(update);
    expect(audit).toBeGreaterThan(movement);
    expect(end).toBeGreaterThan(audit);
    expect(route).toContain('if (isPrismaCode(error, "P2034")) throw new HttpError(409, "SHIFT_SETTLEMENT_CONFLICT_RETRY")');
    expect(route).toContain('orders: { none: { status: "LOADED_ON_VEHICLE" } }');
    expect(route).toContain('"SHIFT_HAS_LOADED_ORDERS"');
  });

  it("retries a transient P2034 and propagates an exhausted conflict", async () => {
    const conflict = Object.assign(new Error("serialization conflict"), { code: "P2034" });
    let attempts = 0;
    expect(await withTransactionRetry(async () => {
      attempts++;
      if (attempts === 1) throw conflict;
      return "settled";
    }, { maxAttempts: 3, baseDelayMs: 0, jitterMs: 0 })).toBe("settled");
    expect(attempts).toBe(2);
    attempts = 0;
    await expect(withTransactionRetry(async () => {
      attempts++;
      throw conflict;
    }, { maxAttempts: 3, baseDelayMs: 0, jitterMs: 0 })).rejects.toBe(conflict);
    expect(attempts).toBe(3);
  });
});
