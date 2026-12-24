import { accountantStoreScope } from "@/lib/accountant-store-access";
import { prisma } from "@/lib/prisma";

export const FINANCE_EXPORT_LIMIT = 5000;
const PAGE_SIZE = 25;
export function financePeriod(value: unknown) { return value === "7" ? 7 : value === "90" ? 90 : 30; }
export function financePage(value: unknown) { return typeof value === "string" && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 1; }
export type FinanceOrder = { id: string; shop: string; deliveredAt: Date; payment: "DELIVERED_PAID" | "DELIVERED_CREDIT"; amount: string };
export async function financialSales(period: unknown, page: unknown, mode: "screen" | "export" = "screen", now = new Date()) {
 const scope = await accountantStoreScope();
 const days = financePeriod(period), currentPage = financePage(page);
 const start = new Date(now.getTime() - days * 86_400_000);
 const limit = mode === "export" ? FINANCE_EXPORT_LIMIT : PAGE_SIZE;
 const offset = mode === "export" ? 0 : (currentPage - 1) * PAGE_SIZE;
 const [rows, [summary]] = await Promise.all([
  prisma.$queryRaw<FinanceOrder[]>`
   SELECT o."id", s."shopName" AS shop, o."deliveredAt", o."status"::text AS payment, o."finalPayableCod"::text AS amount
   FROM "Order" o JOIN "RetailerStore" s ON s."id" = o."retailerId"
   WHERE o."status" IN ('DELIVERED_PAID','DELIVERED_CREDIT') AND o."deliveredAt" >= ${start} AND o."deliveredAt" < ${now} AND (${scope.isAdmin}::boolean OR o."retailerId" = ANY(${scope.retailerStoreIds}::text[]))
   ORDER BY o."deliveredAt" DESC, o."id" DESC LIMIT ${limit + 1}::int OFFSET ${offset}::int`,
  mode === "export" ? [] : prisma.$queryRaw<{ sales: string; paid: string; credit: string; cash: string }[]>`
   SELECT COALESCE(SUM(o."finalPayableCod"), 0)::text AS sales,
    COALESCE(SUM(o."finalPayableCod") FILTER (WHERE o."status" = 'DELIVERED_PAID'), 0)::text AS paid,
    COALESCE(SUM(o."finalPayableCod") FILTER (WHERE o."status" = 'DELIVERED_CREDIT'), 0)::text AS credit,
    (SELECT COALESCE(SUM(c."amount"), 0)::text FROM "CashTransaction" c
     WHERE c."type" = 'DELIVERY_COLLECTION' AND c."createdAt" >= ${start} AND c."createdAt" < ${now}
      AND (${scope.isAdmin}::boolean OR EXISTS (SELECT 1 FROM "Order" collected WHERE c."notes" = ('order:' || collected."id") AND collected."retailerId" = ANY(${scope.retailerStoreIds}::text[])))) AS cash
   FROM "Order" o WHERE o."status" IN ('DELIVERED_PAID','DELIVERED_CREDIT') AND o."deliveredAt" >= ${start} AND o."deliveredAt" < ${now}
    AND (${scope.isAdmin}::boolean OR o."retailerId" = ANY(${scope.retailerStoreIds}::text[]))`,
 ]);
 return { days, page: currentPage, rows: rows.slice(0, limit), hasNext: rows.length > limit, summary };
}
export function financePaymentLabel(payment: FinanceOrder["payment"]) { return payment === "DELIVERED_PAID" ? "مسلّم ومدفوع" : "مسلّم على الحساب"; }
