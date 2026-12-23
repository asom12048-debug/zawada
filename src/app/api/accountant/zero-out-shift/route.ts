import { apiSuccess } from "@/lib/api-response";
import { apiError, HttpError, requireRole } from "@/lib/authorize";
import { D, money } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { isPrismaCode, withTransactionRetry } from "@/lib/prisma-errors";
import { securityAudit } from "@/lib/security-audit";
import { hasCentPrecision } from "@/lib/money-precision";
import { z } from "zod";

const settlementAmount = z.number().finite().nonnegative().max(1_000_000).refine(value => hasCentPrecision(value), "INVALID_MONEY_PRECISION");
const schema = z.object({ shiftId: z.string().cuid(), cashHandedToAccountant: settlementAmount, idempotencyKey: z.string().uuid() }).strict();
const shiftResult = { id: true, status: true, varianceAmount: true, closedAt: true } as const;

export async function POST(request: Request) {
  try {
    const session = await requireRole(["ACCOUNTANT", "ADMIN"]);
    if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE");
    const input = schema.parse(await request.json());
    const handed = D(input.cashHandedToAccountant);
    if (!handed.eq(money(handed))) throw new HttpError(400, "VALIDATION_ERROR");
    const zeroAuditId = `zero-shift:${input.idempotencyKey}`;
    // Retry the entire settlement transaction, including replay checks and balance verification.
    // Failed Serializable attempts must not persist cash movements or accounting audit entries.
    let result;
    try {
      result = await withTransactionRetry(() => prisma.$transaction(async tx => {
        const replay = await tx.cashTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { shiftId: true, type: true, amount: true } });
        if (replay) {
          if (replay.shiftId !== input.shiftId || replay.type !== "CASH_TO_ACCOUNTANT" || !replay.amount.eq(handed)) throw new HttpError(409, "IDEMPOTENCY_KEY_CONFLICT");
          return { shift: await tx.driverShift.findUniqueOrThrow({ where: { id: input.shiftId }, select: shiftResult }), replayed: true };
        }
        const [zeroReplay] = await tx.$queryRaw<{ resourceId: string }[]>`
          SELECT "resourceId" FROM "AccountingAudit" WHERE "action" = 'SHIFT_SETTLED' AND "movementId" = ${zeroAuditId}`;
        if (zeroReplay) {
          if (zeroReplay.resourceId !== input.shiftId || !handed.isZero()) throw new HttpError(409, "IDEMPOTENCY_KEY_CONFLICT");
          return { shift: await tx.driverShift.findUniqueOrThrow({ where: { id: input.shiftId }, select: shiftResult }), replayed: true };
        }
        const current = await tx.driverShift.findUnique({ where: { id: input.shiftId } });
        if (!current || current.status !== "OPEN") throw new HttpError(409, "SHIFT_NOT_OPEN");
        const expected = D(current.currentCashInHand);
        const variance = handed.sub(expected);
        if (!variance.eq(0)) throw new HttpError(409, "ZERO_OUT_VARIANCE");
        // Keep the shift open while any loaded order still needs this shift to confirm delivery.
        const closed = await tx.driverShift.updateMany({
          where: {
            id: current.id,
            status: "OPEN",
            currentCashInHand: current.currentCashInHand,
            orders: { none: { status: "LOADED_ON_VEHICLE" } },
          },
          data: { cashHandedToAccountant: handed, currentCashInHand: 0, varianceAmount: variance, status: "ZEROED_OUT", closedAt: new Date() },
        });
        if (closed.count !== 1) {
          const loadedOrder = await tx.order.findFirst({ where: { shiftId: current.id, status: "LOADED_ON_VEHICLE" }, select: { id: true } });
          throw new HttpError(409, loadedOrder ? "SHIFT_HAS_LOADED_ORDERS" : "SHIFT_BALANCE_CHANGED");
        }
        const movementId = handed.isZero() ? zeroAuditId : (await tx.cashTransaction.create({ data: { shiftId: current.id, type: "CASH_TO_ACCOUNTANT", amount: handed, idempotencyKey: input.idempotencyKey }, select: { id: true } })).id;
        await tx.$executeRaw`
          INSERT INTO "AccountingAudit" ("action", "movementId", "resourceId", "actorId", "actorRole", "amount", "beforeAmount", "afterAmount")
          VALUES ('SHIFT_SETTLED', ${movementId}, ${current.id}, ${session.user.id}, ${session.user.role}, ${handed.toFixed(2)}::numeric, ${expected.toFixed(2)}::numeric, 0.00)`;
        return { shift: await tx.driverShift.findUniqueOrThrow({ where: { id: current.id }, select: shiftResult }), replayed: false };
      }, { isolationLevel: "Serializable" }));
    } catch (error) {
      if (isPrismaCode(error, "P2034")) throw new HttpError(409, "SHIFT_SETTLEMENT_CONFLICT_RETRY");
      throw error;
    }
    securityAudit(request, { action: "SHIFT_ZERO_OUT", result: result.replayed ? "REPLAY" : "SUCCESS", actorId: session.user.id, actorRole: session.user.role, resourceType: "DriverShift", resourceId: result.shift.id, metadata: { amount: input.cashHandedToAccountant } });
    return apiSuccess({ shiftId: result.shift.id, status: result.shift.status, varianceAmount: result.shift.varianceAmount.toString(), closedAt: result.shift.closedAt?.toISOString(), replayed: result.replayed }, { request });
  } catch (error) { return apiError(error, request); }
}
