"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";
import { withTransactionRetry } from "@/lib/prisma-errors";
import { D } from "@/lib/money";
import { MIN_REWARD_UNLOCK, unlockedReward } from "@/lib/reward-unlock";

export async function unlockReward(_state: string, form: FormData) {
  const session = await requireRole(["RETAILER"]);
  const requestId = z.string().uuid().safeParse(form.get("requestId"));
  if (!requestId.success) return "تعذر التحقق من الطلب. حدّث الصفحة.";
  try {
    const result = await withTransactionRetry(() => prisma.$transaction(async tx => {
      const store = await tx.retailerStore.findUnique({ where: { ownerId: session.user.id } });
      if (!store?.isActive) return "الحساب غير متاح.";
      const existing = await tx.$queryRaw<{ retailerId: string }[]>`SELECT "retailerId" FROM "RetailerRewardUnlockLog" WHERE "requestId" = ${requestId.data}::uuid`;
      if (existing.length) return existing[0].retailerId === store.id ? "تم تحويل هذا الرصيد سابقًا." : "تعذر التحقق من الطلب.";
      const previous = await unlockedReward(store.id, tx);
      const amount = D(store.cashbackBalance).sub(previous);
      if (amount.lt(MIN_REWARD_UNLOCK)) return "الحد الأدنى لتحويل الرصيد المكتسب هو 100 شيكل.";
      await tx.$executeRaw`INSERT INTO "RetailerRewardUnlock" ("retailerId", "amount") VALUES (${store.id}, ${amount}) ON CONFLICT ("retailerId") DO UPDATE SET "amount" = "RetailerRewardUnlock"."amount" + EXCLUDED."amount"`;
      await tx.$executeRaw`INSERT INTO "RetailerRewardUnlockLog" ("requestId", "retailerId", "amount") VALUES (${requestId.data}::uuid, ${store.id}, ${amount})`;
      return "تم تفعيل الرصيد للشراء داخل التطبيق.";
    }, { isolationLevel: "Serializable" }));
    revalidatePath("/retailer");
    return result;
  } catch { return "تعذر تحويل الرصيد. راجع المحفظة وحاول مجددًا."; }
}
