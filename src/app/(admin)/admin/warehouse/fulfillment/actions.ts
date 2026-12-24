"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/authorize";
import { cancelOrder } from "@/lib/cancel-order";
import { prisma } from "@/lib/prisma";

export async function cancelPendingOrder(orderId: string, reason: string): Promise<{ ok: boolean; message: string }> {
  const session = await requireRole(["ADMIN"]);
  if (typeof orderId !== "string" || !orderId || orderId.length > 160 || typeof reason !== "string") return { ok: false, message: "بيانات غير صالحة." };
  try {
    const result = await cancelOrder(prisma, { orderId, actorId: session.user.id, reason });
    if (result === "INVALID_REASON") return { ok: false, message: "اكتب سبب الإلغاء (من 5 إلى 300 حرف)." };
    if (result === "NOT_FOUND") return { ok: false, message: "الطلب غير موجود." };
    if (result === "NOT_CANCELLABLE") return { ok: false, message: "لا يمكن إلغاء الطلب بعد دخوله التنفيذ. حدّث الصفحة." };
    revalidatePath("/admin/warehouse/fulfillment");
    revalidatePath("/retailer/orders");
    return { ok: true, message: "تم إلغاء الطلب." };
  } catch { return { ok: false, message: "تعذر إلغاء الطلب. حدّث الصفحة وتحقق من حالته." }; }
}
