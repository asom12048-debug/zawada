"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/authorize";
import { canCorrectOrder, correctionHasLinks, priceCorrection } from "@/lib/admin-order-correction";
import { D } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { withTransactionRetry } from "@/lib/prisma-errors";
import { businessDayBounds } from "@/lib/business-calendar";

export async function correctAdminShopOrder(storeId: string, orderId: string, version: string, _state: string, form: FormData) {
 const session = await requireRole(["ADMIN"]);
 const details = form.get("notes"), reason = form.get("reason");
 if (![storeId, orderId, version].every(value => typeof value === "string" && value.length > 0 && value.length <= 160) || typeof details !== "string" || details.length > 500 || typeof reason !== "string" || reason.trim().length < 5 || reason.trim().length > 300) return "أدخل سبب التصحيح وتحقق من البيانات.";
 const quantities = new Map<string, number>();
 for (const [key, value] of form) {
  if (!key.startsWith("qty:")) continue;
  const id = key.slice(4);
  if (!id || id.length > 160 || quantities.has(id) || quantities.size >= 100 || typeof value !== "string" || !/^[1-9]\d{0,2}$/.test(value)) return "الكميات لازم تكون أعداد صحيحة من ١ إلى ٩٩٩.";
  quantities.set(id, Number(value));
 }
 try {
  const result = await withTransactionRetry(() => prisma.$transaction(async tx => {
   const [scope] = await tx.$queryRaw<{ id: string }[]>`SELECT o."id" FROM "Order" o JOIN "ShopFieldEnrollment" e ON e."storeId" = o."retailerId" WHERE o."id" = ${orderId} AND o."retailerId" = ${storeId} FOR UPDATE OF o`;
   if (!scope) return "الطلب غير موجود لهذا المحل.";
   const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: { include: { product: { select: { isActive: true } } } }, retailer: { select: { maxDailySpend: true } } } });
   if (!order || order.updatedAt.toISOString() !== version) return "الطلب تغيّر. حدّث الصفحة قبل التصحيح.";
   if (!canCorrectOrder({ ...order, linked: await correctionHasLinks(tx, orderId) })) return "هالطلب ما بقبل التصحيح لأنه دخل التنفيذ أو ارتبط بالكاش باك.";
   const next = priceCorrection(order.items, quantities);
   if (!next) return "تحقق من كميات كل أصناف الطلب.";
   if (order.items.some(item => !item.product.isActive && (quantities.get(item.id) ?? 0) > item.quantity)) return "ما بتقدر تزيد كمية صنف موقوف.";
   const notes = details.trim() || null;
   const changed = order.items.filter(item => quantities.get(item.id) !== item.quantity);
   if (!changed.length && notes === order.notes) return "ما في تغييرات للحفظ.";
   if (next.finalPayableCod.gt(order.finalPayableCod)) {
    const { start, end } = businessDayBounds(order.createdAt);
    const sameDay = await tx.order.aggregate({ where: { id: { not: orderId }, retailerId: storeId, status: { notIn: ["POSTPONED_CLOSED", "CANCELLED"] }, createdAt: { gte: start, lt: end } }, _sum: { finalPayableCod: true } });
    if (D(sameDay._sum.finalPayableCod ?? 0).add(next.finalPayableCod).gt(order.retailer.maxDailySpend)) return "التصحيح بتجاوز سقف طلبات المحل لليوم نفسه.";
   }
   const { lines, ...totals } = next;
   const changedIds = new Set(changed.map(item => item.id));
   for (const { id, ...data } of lines) if (changedIds.has(id)) await tx.orderItem.update({ where: { id }, data });
   await tx.order.update({ where: { id: orderId }, data: { ...(changed.length ? totals : {}), notes } });
   const before = JSON.stringify({ notes: order.notes, payable: order.finalPayableCod.toString(), lines: changed.map(({ id, quantity }) => ({ id, quantity })) });
   const after = JSON.stringify({ notes, payable: changed.length ? totals.finalPayableCod.toString() : order.finalPayableCod.toString(), lines: lines.filter(item => changedIds.has(item.id)).map(({ id, quantity }) => ({ id, quantity })) });
   await tx.$executeRaw`INSERT INTO "AdminOrderCorrection" ("id", "orderId", "actorId", "reason", "before", "after") VALUES (${randomUUID()}, ${orderId}, ${session.user.id}, ${reason.trim()}, ${before}::jsonb, ${after}::jsonb)`;
   return "";
  }, { isolationLevel: "Serializable" }));
  if (result) return result;
  revalidatePath("/admin/field-shops");
  revalidatePath("/admin/product-demand");
  revalidatePath("/retailer/orders");
  return "تم حفظ التصحيح وتسجيله.";
 } catch { return "تعذّر حفظ التصحيح. حدّث الصفحة وتحقق من حالة الطلب."; }
}
