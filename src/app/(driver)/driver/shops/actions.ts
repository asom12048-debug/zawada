"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { revalidatePath } from "next/cache";
import { CATALOG_IMAGE_MAX_BYTES, detectCatalogImage } from "@/lib/catalog-image-upload";
import { normalizeRetailerPhone, retailerRegistration } from "@/lib/retailer-phone";
import { fieldEnrollmentVerificationMode, verifyAgentPresence } from "@/lib/retailer-sms-verify";
import { currentFieldAgent } from "@/lib/shop-field-agents";
import { securityAudit } from "@/lib/security-audit";
import { prisma } from "@/lib/prisma";

const failure = (message: string) => ({ ok: false as const, message });

// Kept as a compatibility-safe action for stale clients; never sends SMS.
export async function sendFieldShopCode(_phone: string) {
  if (!await currentFieldAgent()) return failure("صلاحية إضافة المحلات غير مفعّلة.");
  return failure("خدمة الرسائل غير مربوطة. أضف مزود تحقق جديد قبل إرسال الأكواد.");
}

export async function enrollFieldShop(form: FormData) {
  const agentId = await currentFieldAgent();
  const mode = fieldEnrollmentVerificationMode();
  const audit = (result: "SUCCESS" | "DENIED" | "FAILURE", reason?: string, storeId?: string) =>
    securityAudit(undefined, {
      action: "FIELD_SHOP_ENROLLMENT",
      result,
      actorId: agentId ?? undefined,
      actorRole: "DRIVER",
      resourceType: "RetailerStore",
      resourceId: storeId,
      reason,
      metadata: { verificationMode: mode ?? "unconfigured" },
    });

  if (!agentId || mode !== "agent_presence") {
    audit("DENIED", "unauthorized_or_unconfigured");
    return failure("التحقق من هوية صاحب المحل غير متاح.");
  }

  const text = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const number = (key: string) => text(key) ? Number(text(key)) : NaN;
  const rawPhone = text("phone");
  const phone = rawPhone.length <= 40 ? normalizeRetailerPhone(rawPhone) : null;
  const confirmedPhone = normalizeRetailerPhone(text("confirmedPhone"));
  const ownerPresent = text("ownerPresent") === "true";
  const password = randomBytes(24).toString("base64url");
  const profile = retailerRegistration.safeParse({
    name: text("name"),
    shopName: text("shopName"),
    city: text("city"),
    zone: text("zone"),
    address: text("address"),
    latitude: number("latitude"),
    longitude: number("longitude"),
    password,
  });
  const file = form.get("photo");

  if (!profile.success || !phone || !file || typeof file === "string" || !file.size ||
      file.size > CATALOG_IMAGE_MAX_BYTES ||
      !verifyAgentPresence(agentId, phone, confirmedPhone ?? "", ownerPresent)) {
    audit("DENIED", "invalid_form_or_attestation");
    return failure("أكمل بيانات المحل والتحقق من حضور صاحب المحل وموافقته.");
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = detectCatalogImage(bytes);
    if (!mime || (file.type && file.type !== mime)) {
      audit("DENIED", "invalid_photo");
      return failure("صيغة صورة المحل غير مدعومة.");
    }

    const { name, shopName, city, zone, address, latitude, longitude } = profile.data;
    const email = `shop-${randomUUID()}@retailer.invalid`;
    const passwordHash = await hash(password, 12);
    const activationDigest = await hash(password, 12);

    const storeId = await prisma.$transaction(async tx => {
      const [grant] = await tx.$queryRaw<{ userId: string }[]>`SELECT "userId" FROM "ShopFieldAgent" WHERE "userId" = ${agentId} AND "enabled" FOR UPDATE`;
      if (!grant) throw new Error("grant unavailable");

      const old = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE regexp_replace(translate("phone", '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^0-9]', '', 'g') IN (${phone.slice(1)}, ${"00" + phone.slice(1)}, ${"0" + phone.slice(4)}, ${phone.slice(4)}) LIMIT 1`;
      if (old.length) throw new Error("duplicate phone");

      const user = await tx.user.create({
        data: {
          name,
          phone,
          email,
          passwordHash,
          passwordChangeRequired: true,
          role: "RETAILER",
          retailerStore: { create: { shopName, city, zone, address } },
        },
        select: { id: true, retailerStore: { select: { id: true } } },
      });
      if (!user.retailerStore) throw new Error("store missing");

      await tx.$executeRaw`INSERT INTO "RetailerPhoneAccount" ("phone", "userId", "latitude", "longitude") VALUES (${phone}, ${user.id}, ${latitude}, ${longitude})`;
      await tx.$executeRaw`INSERT INTO "ShopFieldEnrollment" ("storeId", "agentId", "photo", "mime", "activationDigest") VALUES (${user.retailerStore.id}, ${agentId}, ${bytes}, ${mime}, ${activationDigest})`;
      return user.retailerStore.id;
    });

    audit("SUCCESS", undefined, storeId);
    revalidatePath("/driver/shops");
    revalidatePath("/admin/shop-enrollment");
    return { ok: true as const, email, password };
  } catch {
    audit("FAILURE", "enrollment_failed");
    return failure("تعذّر حفظ المحل. تحقق أن الرقم غير مستخدم.");
  }
}
