import { HttpError } from "@/lib/authorize";
import { accountantStoreScope } from "@/lib/accountant-store-access";
import { financePage, FINANCE_EXPORT_LIMIT } from "@/lib/accounting-report";
import { prisma } from "@/lib/prisma";

export async function loadAccountingOverview() {
 const scope = await accountantStoreScope();
 const [summary] = await prisma.$queryRaw<{ balance: string; shops: bigint; review: bigint; openShifts: bigint; cashInHand: string; alertShifts: bigint }[]>`
  SELECT COALESCE(SUM(r.remaining) FILTER (WHERE r.eligible AND r.remaining > 0), 0)::text AS balance,
   COUNT(DISTINCT r."retailerId") FILTER (WHERE r.eligible AND r.remaining > 0) AS shops,
   COUNT(*) FILTER (WHERE NOT r.eligible) AS review,
   (SELECT COUNT(*) FROM "DriverShift" WHERE status = 'OPEN') AS "openShifts",
   (SELECT COALESCE(SUM("currentCashInHand"), 0)::text FROM "DriverShift" WHERE status = 'OPEN') AS "cashInHand",
   (SELECT COUNT(*) FROM "DriverShift" s WHERE s.status = 'OPEN' AND EXISTS (SELECT 1 FROM "CashAlert" a WHERE a."shiftId" = s.id AND NOT a."isResolved")) AS "alertShifts"
  FROM "AccountingReceivable" r
  WHERE (${scope.isAdmin}::boolean OR r."retailerId" = ANY(${scope.retailerStoreIds}::text[]))`;
 return summary;
}

export type ShiftMovement = { id: string; type: string; amount: string; createdAt: Date };
export async function loadShiftMovements(id: string | null, index: unknown, mode: "screen" | "export" = "screen") {
 await accountantStoreScope();
 if (!id || id.length > 128) throw new HttpError(400, "INVALID_SHIFT_ID");
 const page = financePage(index);
 const limit = mode === "export" ? FINANCE_EXPORT_LIMIT : 25;
 const offset = mode === "export" ? 0 : (page - 1) * limit;
 return prisma.$transaction(async tx => {
  const shift = await tx.driverShift.findUnique({ where: { id }, select: { id: true, status: true, openedAt: true, closedAt: true, driver: { select: { name: true } }, currentCashInHand: true, totalCollectedCash: true, totalAtmDeposits: true, cashHandedToAccountant: true, varianceAmount: true } });
  if (!shift) throw new HttpError(404, "SHIFT_NOT_FOUND");
  const rows = await tx.$queryRaw<ShiftMovement[]>`
   SELECT id, type::text, amount::text, "createdAt" FROM "CashTransaction" WHERE "shiftId" = ${id}
   ORDER BY "createdAt" ASC, id ASC LIMIT ${limit + 1}::int OFFSET ${offset}::int`;
  return { shift, rows: rows.slice(0, limit), page, hasNext: rows.length > limit };
 }, { isolationLevel: "RepeatableRead" });
}

const movementLabels: Record<string, string> = { SHIFT_OPENING: "افتتاح الوردية", ATM_DEPOSIT: "إيداع صرّاف", CASH_TO_ACCOUNTANT: "تسليم للمحاسب", VARIANCE: "فرق تسوية", DELIVERY_COLLECTION: "تحصيل توصيل" };
export function movementLabel(type: string) { return Object.hasOwn(movementLabels, type) ? movementLabels[type] : type; }
