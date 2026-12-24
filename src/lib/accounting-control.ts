import { accountantStoreScope } from "@/lib/accountant-store-access";
import { financePage, financePeriod, FINANCE_EXPORT_LIMIT } from "@/lib/accounting-report";
import { prisma } from "@/lib/prisma";

export type ControlView = "balances" | "receipts";
export type ControlParams = Record<string, string | string[] | undefined>;
export function controlFilters(params: ControlParams) {
 const view: ControlView = params.view === "receipts" ? "receipts" : "balances";
 const method = params.method === "CASH" || params.method === "BANK_TRANSFER" ? params.method : "";
 return { view, method, days: financePeriod(params.days), page: financePage(params.page), q: typeof params.q === "string" ? params.q.trim().slice(0, 100) : "" };
}

type BalanceRow = { id: string; shop: string; orders: bigint; remaining: string; recent: string; middle: string; older: string; oldest: string };
type ReceiptRow = { id: string; orderId: string; shop: string; amount: string; method: string; reference: string; actor: string; createdAt: Date };
export async function loadAccountingControl(params: ControlParams, mode: "screen" | "export" = "screen", now = new Date()) {
 const scope = await accountantStoreScope();
 const filters = controlFilters(params);
 const limit = mode === "export" ? FINANCE_EXPORT_LIMIT : 25;
 const offset = mode === "export" ? 0 : (filters.page - 1) * limit;
 if (filters.view === "receipts") {
  const start = new Date(now.getTime() - filters.days * 86_400_000);
  const rows = await prisma.$queryRaw<ReceiptRow[]>`
   SELECT p."id"::text AS id, p."orderId", s."shopName" AS shop, p."amount"::text, p."method", p."reference", u."name" AS actor, p."createdAt"
   FROM "ReceivablePayment" p JOIN "Order" o ON o."id" = p."orderId"
   JOIN "RetailerStore" s ON s."id" = o."retailerId" JOIN "User" u ON u."id" = p."recordedById"
   WHERE p."createdAt" >= ${start} AND p."createdAt" < ${now}
     AND (${filters.method} = '' OR p."method" = ${filters.method})
     AND (${scope.isAdmin}::boolean OR o."retailerId" = ANY(${scope.retailerStoreIds}::text[]))
     AND strpos(lower(concat_ws(' ', s."shopName", p."orderId", p."reference")), lower(${filters.q})) > 0
   ORDER BY p."createdAt" DESC, p."id" DESC LIMIT ${limit + 1}::int OFFSET ${offset}::int`;
  return { view: "receipts" as const, filters, rows: rows.slice(0, limit), hasNext: rows.length > limit };
 }
 const rows = await prisma.$queryRaw<BalanceRow[]>`
  WITH open_orders AS (
   SELECT "retailerId", shop, remaining,
    GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (${now}::timestamptz - "deliveredAt"::timestamptz)) / 86400)) AS age
   FROM "AccountingReceivable"
   WHERE eligible AND remaining > 0
     AND (${scope.isAdmin}::boolean OR "retailerId" = ANY(${scope.retailerStoreIds}::text[]))
     AND strpos(lower(shop), lower(${filters.q})) > 0
  ) SELECT "retailerId" AS id, shop, COUNT(*) AS orders, SUM(remaining)::text AS remaining,
    COALESCE(SUM(remaining) FILTER (WHERE age <= 30), 0)::text AS recent,
    COALESCE(SUM(remaining) FILTER (WHERE age BETWEEN 31 AND 60), 0)::text AS middle,
    COALESCE(SUM(remaining) FILTER (WHERE age BETWEEN 61 AND 90), 0)::text AS older,
    COALESCE(SUM(remaining) FILTER (WHERE age > 90), 0)::text AS oldest
  FROM open_orders GROUP BY "retailerId", shop ORDER BY SUM(remaining) DESC, shop, "retailerId"
  LIMIT ${limit + 1}::int OFFSET ${offset}::int`;
 return { view: "balances" as const, filters, rows: rows.slice(0, limit), hasNext: rows.length > limit };
}

export const balanceColumns = ["المحل", "عدد الطلبات المفتوحة", "المتبقي (شيكل)", "٠–٣٠ يومًا", "٣١–٦٠ يومًا", "٦١–٩٠ يومًا", "أكثر من ٩٠ يومًا"];
export const receiptColumns = ["وقت التسجيل (UTC)", "المحل", "رقم الطلب", "المبلغ (شيكل)", "طريقة الدفع", "المرجع", "سجّلها"];
export const receiptMethod = (method: string) => method === "CASH" ? "نقدًا" : "تحويل بنكي";
export function accountingControlRows(report: Awaited<ReturnType<typeof loadAccountingControl>>) {
 return report.view === "balances" ? [balanceColumns, ...report.rows.map(row => [row.shop, row.orders.toString(), row.remaining, row.recent, row.middle, row.older, row.oldest])] : [receiptColumns, ...report.rows.map(row => [row.createdAt.toISOString(), row.shop, row.orderId, row.amount, receiptMethod(row.method), row.reference, row.actor])];
}
