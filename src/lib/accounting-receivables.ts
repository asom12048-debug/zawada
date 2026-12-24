import { HttpError } from "@/lib/authorize";
import { accountantStoreScope, assertStoreInAccountantScope } from "@/lib/accountant-store-access";
import { financePage } from "@/lib/accounting-report";
import { D } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const TAKE = 25;
const roles = ["ACCOUNTANT", "ADMIN"] as const;
export const receivablePaymentInput = z.object({
 id: z.string().uuid(), orderId: z.string().min(1).max(128),
 amount: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/).refine(value => /[1-9]/.test(value)),
 method: z.enum(["CASH", "BANK_TRANSFER"]), reference: z.string().trim().min(2).max(100),
}).strict();
type PaymentInput = z.infer<typeof receivablePaymentInput>;
type Receivable = { id: string; shop: string; deliveredAt: Date | null; original: string; paid: string; remaining: string; eligible: boolean };
type Payment = { id: string; amount: string; method: PaymentInput["method"]; reference: string; actor: string; createdAt: Date };

export async function listReceivables(search: unknown, state: unknown, index: unknown, storeFilter?: unknown) {
 const scope = await accountantStoreScope();
 const q = typeof search === "string" ? search.trim().slice(0, 100) : "";
 const store = typeof storeFilter === "string" && storeFilter.length <= 128 ? storeFilter.trim() : "";
 if (store) assertStoreInAccountantScope(scope, store);
 const status = state === "paid" || state === "review" ? state : "open";
 const page = financePage(index);
 return prisma.$transaction(async tx => {
  const [totals] = await tx.$queryRaw<{ remaining: string; paid: string; review: bigint }[]>`
   SELECT COALESCE(SUM(remaining) FILTER (WHERE eligible), 0)::text AS remaining,
          COALESCE(SUM(paid), 0)::text AS paid, COUNT(*) FILTER (WHERE NOT eligible) AS review
   FROM "AccountingReceivable"
   WHERE (${scope.isAdmin}::boolean OR "retailerId" = ANY(${scope.retailerStoreIds}::text[]))
     AND (${store} = '' OR "retailerId" = ${store})`;
  const rows = await tx.$queryRaw<Receivable[]>`
   SELECT "id", shop, "deliveredAt", original::text, paid::text, remaining::text, eligible
   FROM "AccountingReceivable"
   WHERE (${scope.isAdmin}::boolean OR "retailerId" = ANY(${scope.retailerStoreIds}::text[]))
     AND (${store} = '' OR "retailerId" = ${store})
     AND strpos(lower(concat_ws(' ', shop, "id")), lower(${q})) > 0
     AND CASE ${status} WHEN 'review' THEN NOT eligible WHEN 'paid' THEN eligible AND remaining = 0 ELSE eligible AND remaining > 0 END
   ORDER BY "deliveredAt" DESC NULLS LAST, "id" DESC LIMIT ${TAKE + 1}::int OFFSET ${(page - 1) * TAKE}::int`;
  return { rows: rows.slice(0, TAKE), hasNext: rows.length > TAKE, totals, q, status, page, store };
 }, { isolationLevel: "RepeatableRead" });
}

export async function receivableDetails(id: string, index: unknown) {
 const scope = await accountantStoreScope();
 if (!id || id.length > 128) return null;
 const page = financePage(index);
 return prisma.$transaction(async tx => {
  const [order] = await tx.$queryRaw<Receivable[]>`SELECT "id", shop, "deliveredAt", original::text, paid::text, remaining::text, eligible FROM "AccountingReceivable" WHERE "id" = ${id} AND (${scope.isAdmin}::boolean OR "retailerId" = ANY(${scope.retailerStoreIds}::text[]))`;
  if (!order) return null;
  const payments = await tx.$queryRaw<Payment[]>`
   SELECT p."id"::text, p."amount"::text, p."method", p."reference", p."createdAt", u."name" AS actor
   FROM "ReceivablePayment" p JOIN "User" u ON u."id" = p."recordedById" WHERE p."orderId" = ${id}
   ORDER BY p."createdAt" DESC, p."id" DESC LIMIT ${TAKE + 1}::int OFFSET ${(page - 1) * TAKE}::int`;
  return { order, payments: payments.slice(0, TAKE), hasNext: payments.length > TAKE, page };
 }, { isolationLevel: "RepeatableRead" });
}

export async function recordReceivablePayment(value: unknown) {
 const scope = await accountantStoreScope();
 const input = receivablePaymentInput.parse(value);
 const amount = D(input.amount);
 // Serialize posts for this order. Read the ledger in a separate statement after obtaining the lock.
 return prisma.$transaction(async tx => {
  const [locked] = await tx.$queryRaw<{ id: string }[]>`
   SELECT o."id" FROM "Order" o JOIN "AccountingReceivable" r ON r."id" = o."id"
   WHERE o."id" = ${input.orderId}
     AND (${scope.isAdmin}::boolean OR r."retailerId" = ANY(${scope.retailerStoreIds}::text[]))
   FOR UPDATE OF o`;
  if (!locked) throw new HttpError(404, "RECEIVABLE_NOT_FOUND");
  const [replay] = await tx.$queryRaw<{ orderId: string; recordedById: string; amount: string; method: string; reference: string }[]>`
   SELECT "orderId", "recordedById", "amount"::text, "method", "reference" FROM "ReceivablePayment" WHERE "id" = ${input.id}::uuid`;
  if (replay) {
   if (replay.orderId !== input.orderId || replay.recordedById !== scope.actorId || !amount.eq(replay.amount) || replay.method !== input.method || replay.reference !== input.reference) throw new HttpError(409, "PAYMENT_CONFLICT");
   return { replayed: true };
  }
  const [order] = await tx.$queryRaw<{ eligible: boolean; remaining: string }[]>`SELECT eligible, remaining::text FROM "AccountingReceivable" WHERE "id" = ${input.orderId}`;
  if (!order?.eligible) throw new HttpError(409, "RECEIVABLE_REVIEW_REQUIRED");
  if (amount.gt(order.remaining)) throw new HttpError(409, "PAYMENT_EXCEEDS_BALANCE");
  const inserted = await tx.$executeRaw`
   INSERT INTO "ReceivablePayment" ("id", "orderId", "recordedById", "amount", "method", "reference")
   VALUES (${input.id}::uuid, ${input.orderId}, ${scope.actorId}, ${amount.toFixed(2)}::numeric, ${input.method}, ${input.reference}) ON CONFLICT DO NOTHING`;
  if (inserted !== 1) throw new HttpError(409, "PAYMENT_CONFLICT");
  return { replayed: false };
 }, { isolationLevel: "ReadCommitted" });
}
