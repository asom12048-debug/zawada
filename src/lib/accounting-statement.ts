import { HttpError, requireRole } from "@/lib/authorize";
import { FINANCE_EXPORT_LIMIT } from "@/lib/accounting-report";
import { csvCell } from "@/lib/field-shop-csv";
import { prisma } from "@/lib/prisma";
import { accountantStoreScope, assertStoreInAccountantScope } from "@/lib/accountant-store-access";

function parseDate(value: string | null) {
 if (!value || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
 const date = new Date(`${value}T00:00:00.000Z`);
 return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}
export function statementPeriod(from: string | null, to: string | null) {
 const start = parseDate(from), last = parseDate(to);
 if (!start || !last || start > last) return null;
 const end = new Date(last.getTime() + 86_400_000);
 if (end.getTime() - start.getTime() > 366 * 86_400_000) return null;
 return { from: start.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10), start: start.toISOString(), end: end.toISOString() };
}

type StatementRow = { shop: string; opening: string; closing: string; review: bigint; occurredAt: Date | null; kind: number | null; orderId: string | null; reference: string | null; method: string | null; debit: string | null; credit: string | null; balance: string | null };
export const statementNote = "يشمل فقط الطلبات الآجلة المؤهّلة والدفعات المسجّلة لها. الطلبات التي تحتاج مراجعة والدفعات غير المسجّلة لا تدخل في الرصيد.";

export async function exportAccountStatement(store: string | null, from: string | null, to: string | null) {
 const scope = await accountantStoreScope();
 const period = statementPeriod(from, to);
 if (!store || store.length > 128 || !period) throw new HttpError(400, "INVALID_STATEMENT_FILTERS");
 assertStoreInAccountantScope(scope, store);
 const rows = await prisma.$transaction(async tx => {
  await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
  return tx.$queryRaw<StatementRow[]>`
   WITH account AS (SELECT "id", "shopName" AS shop FROM "RetailerStore" WHERE "id" = ${store}),
   bounds AS (SELECT ${period.start}::timestamptz AS start_at, ${period.end}::timestamptz AS end_at),
   receivables AS (
    SELECT a."id", a."deliveredAt", a.original, a.eligible FROM "AccountingReceivable" a JOIN account s ON s."id" = a."retailerId"
   ), movements AS (
    SELECT r."deliveredAt"::timestamptz AS at, 0 AS kind, r."id" AS "orderId", r."id" AS tie, NULL::text AS reference, NULL::text AS method, r.original AS debit, 0.00::numeric AS credit
    FROM receivables r CROSS JOIN bounds b WHERE r.eligible AND r."deliveredAt"::timestamptz < b.end_at
    UNION ALL
    SELECT p."createdAt", 1, p."orderId", p."id"::text, p."reference", p."method", 0.00::numeric, p."amount"
    FROM "ReceivablePayment" p JOIN receivables r ON r."id" = p."orderId" CROSS JOIN bounds b
    WHERE r.eligible AND r."deliveredAt"::timestamptz < b.end_at AND p."createdAt" < b.end_at
   ), totals AS (
    SELECT COALESCE(SUM(debit - credit) FILTER (WHERE at < b.start_at), 0.00) AS opening, COALESCE(SUM(debit - credit), 0.00) AS closing
    FROM movements CROSS JOIN bounds b
   ), lines AS (
    SELECT m.*, t.opening + SUM(m.debit - m.credit) OVER (ORDER BY m.at, m.kind, m.tie ROWS UNBOUNDED PRECEDING) AS balance
    FROM movements m CROSS JOIN totals t CROSS JOIN bounds b WHERE m.at >= b.start_at
    ORDER BY m.at, m.kind, m.tie LIMIT ${FINANCE_EXPORT_LIMIT + 1}::int
   )
   SELECT s.shop, t.opening::text, t.closing::text,
    (SELECT COUNT(*) FROM receivables r CROSS JOIN bounds b WHERE NOT r.eligible AND (r."deliveredAt" IS NULL OR r."deliveredAt"::timestamptz < b.end_at)) AS review,
    l.at AS "occurredAt", l.kind, l."orderId", l.reference, l.method, l.debit::text, l.credit::text, l.balance::text
   FROM account s CROSS JOIN totals t LEFT JOIN lines l ON TRUE ORDER BY l.at, l.kind, l.tie`;
 });
 if (!rows.length) throw new HttpError(404, "STATEMENT_STORE_NOT_FOUND");
 if (rows.length > FINANCE_EXPORT_LIMIT) throw new HttpError(422, "STATEMENT_TOO_LARGE");
 return statementCsv(period, rows);
}

export function statementCsv(period: { from: string; to: string }, rows: readonly [StatementRow, ...StatementRow[]] | readonly StatementRow[]) {
 const first = rows[0];
 if (!first) throw new Error("STATEMENT_STORE_NOT_FOUND");
 const prefix = [first.shop, period.from, period.to];
 const csv = [
  ["المحل", "من (UTC)", "إلى (UTC)", "وقت الحركة (UTC)", "نوع الحركة", "رقم الطلب", "مرجع الدفعة", "طريقة الدفع", "مدين (شيكل)", "دائن (شيكل)", "الرصيد (شيكل)", "ملاحظات"],
  [...prefix, "", "رصيد افتتاحي", "", "", "", "", "", first.opening, ""],
  ...rows.flatMap(row => row.occurredAt ? [[...prefix, row.occurredAt.toISOString(), row.kind === 0 ? "طلب آجل" : "دفعة", row.orderId, row.reference, row.method === "CASH" ? "نقدًا" : row.method === "BANK_TRANSFER" ? "تحويل بنكي" : "", row.debit, row.credit, row.balance, ""]] : []),
  [...prefix, "", "رصيد ختامي", "", "", "", "", "", first.closing, `${statementNote} عدد الطلبات المستثناة للمراجعة: ${first.review}.`],
 ];
 return "\uFEFF" + csv.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
