import { accountantStoreScope } from "@/lib/accountant-store-access";
import { financePage, FINANCE_EXPORT_LIMIT } from "@/lib/accounting-report";
import { csvCell } from "@/lib/field-shop-csv";
import { prisma } from "@/lib/prisma";

export type AuditParams = Record<string, string | string[] | undefined>;
type AlertReason = "NEGATIVE_BALANCE" | "BALANCE_MISMATCH" | "SHIFT_NOT_ZERO" | "NONPOSITIVE_PAYMENT";
type AuditEntry = { action: "RECEIVABLE_PAYMENT" | "SHIFT_SETTLED"; movementId: string; resourceId: string; actor: string; actorRole: "ADMIN" | "ACCOUNTANT"; amount: string; beforeAmount: string; afterAmount: string; changeAmount: string; reference: string | null; createdAt: Date; alertReason: AlertReason | null; alertCount: bigint };

function bound(value: AuditParams[string]) {
 if (value === undefined || value === "") return null;
 if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return undefined;
 const date = new Date(`${value}T00:00:00.000Z`);
 return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : undefined;
}

export async function loadAccountingAudit(params: AuditParams, mode: "screen" | "export" = "screen") {
 const scope = await accountantStoreScope();
 const isAdmin = scope.isAdmin;
 const actorId = scope.actorId;
 const action = params.action === "RECEIVABLE_PAYMENT" || params.action === "SHIFT_SETTLED" ? params.action : "";
 const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
 const page = financePage(params.page);
 const start = bound(params.from), last = bound(params.to);
 const from = start ? start.toISOString().slice(0, 10) : "";
 const to = last ? last.toISOString().slice(0, 10) : "";
 const filters = { page, action, q, isAdmin, from, to };
 if (start === undefined || last === undefined || (start && last && start > last)) return { ...filters, invalidRange: true, rows: [] as AuditEntry[], hasNext: false, alertCount: 0n };
 const end = last ? new Date(last.getTime() + 86_400_000).toISOString() : null;
 const since = start?.toISOString() ?? null;
 const limit = mode === "export" ? FINANCE_EXPORT_LIMIT : 25;
 const offset = mode === "export" ? 0 : (page - 1) * limit;
 const rows = await prisma.$queryRaw<AuditEntry[]>`
  SELECT a."action", a."movementId", a."resourceId", u."name" AS actor, a."actorRole", a."amount"::text,
   a."beforeAmount"::text, a."afterAmount"::text, (a."afterAmount" - a."beforeAmount")::text AS "changeAmount", a."reference", a."createdAt",
   flags.reason AS "alertReason", COUNT(flags.reason) OVER () AS "alertCount"
  FROM "AccountingAudit" a JOIN "User" u ON u."id" = a."actorId"
  CROSS JOIN LATERAL (SELECT CASE
   WHEN a."beforeAmount" < 0 OR a."afterAmount" < 0 THEN 'NEGATIVE_BALANCE'
   WHEN a."action" = 'RECEIVABLE_PAYMENT' AND a."amount" <= 0 THEN 'NONPOSITIVE_PAYMENT'
   WHEN a."action" = 'SHIFT_SETTLED' AND a."afterAmount" <> 0 THEN 'SHIFT_NOT_ZERO'
   WHEN a."beforeAmount" - a."afterAmount" <> a."amount" THEN 'BALANCE_MISMATCH'
   ELSE NULL END AS reason) flags
  WHERE (${isAdmin}::boolean OR (
    a."actorId" = ${actorId} AND a."actorRole" = 'ACCOUNTANT'
    AND (a."action" = 'SHIFT_SETTLED' OR (a."action" = 'RECEIVABLE_PAYMENT' AND EXISTS (
      SELECT 1 FROM "AccountingReceivable" scoped
      WHERE scoped."id" = a."resourceId" AND scoped."retailerId" = ANY(${scope.retailerStoreIds}::text[])
    )))
   ))
   AND (${action} = '' OR a."action" = ${action})
   AND strpos(lower(concat_ws(' ', a."resourceId", a."movementId", a."reference", u."name")), lower(${q})) > 0
   AND (${since}::timestamptz IS NULL OR a."createdAt" >= ${since}::timestamptz)
   AND (${end}::timestamptz IS NULL OR a."createdAt" < ${end}::timestamptz)
  ORDER BY a."createdAt" DESC, a."action", a."movementId" LIMIT ${limit + 1}::int OFFSET ${offset}::int`;
 return { ...filters, invalidRange: false, rows: rows.slice(0, limit), hasNext: rows.length > limit, alertCount: rows[0]?.alertCount ?? 0n };
}

const alertLabels: Record<AlertReason, string> = {
 NEGATIVE_BALANCE: "الرصيد قبل الحركة أو بعدها سالب",
 BALANCE_MISMATCH: "انخفاض الرصيد لا يساوي مبلغ الحركة",
 SHIFT_NOT_ZERO: "رصيد الوردية بعد التسوية ليس صفرًا",
 NONPOSITIVE_PAYMENT: "مبلغ دفعة الذمة ليس موجبًا",
};
export const auditAlertLabel = (reason: AlertReason | null) => reason ? alertLabels[reason] : "";
export const auditActionLabel = (action: AuditEntry["action"]) => action === "RECEIVABLE_PAYMENT" ? "تسجيل دفعة ذمة" : "تسوية وردية";
export const auditBalanceLabel = (action: AuditEntry["action"]) => action === "RECEIVABLE_PAYMENT" ? "متبقي الذمة" : "النقد المتوقع في الوردية";
const csvAmount = (value: string) => /^-?\d+(?:\.\d+)?$/.test(value) ? `"${value}"` : csvCell(value);
export function accountingAuditCsv(rows: readonly AuditEntry[]) {
 const columns = ["وقت التسجيل (UTC)", "العملية", "رقم الطلب أو الوردية", "مرجع الحركة", "مرجع الدفعة", "سجّلها", "الدور", "نوع الرصيد", "مبلغ الحركة (شيكل)", "قبل (شيكل)", "بعد (شيكل)", "الفرق: بعد ناقص قبل (شيكل)", "سبب التنبيه"];
 const lines = rows.map(row => [...[row.createdAt.toISOString(), auditActionLabel(row.action), row.resourceId, row.movementId, row.reference, row.actor, row.actorRole === "ADMIN" ? "أدمن" : "محاسب", auditBalanceLabel(row.action)].map(csvCell), ...[row.amount, row.beforeAmount, row.afterAmount, row.changeAmount].map(csvAmount), csvCell(auditAlertLabel(row.alertReason))].join(","));
 return "\uFEFF" + [columns.map(csvCell).join(","), ...lines].join("\r\n") + "\r\n";
}
