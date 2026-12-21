"use server";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { revalidatePath } from "next/cache";
import { requestRetailerCode } from "@/app/(auth)/retailer-account-actions";
import { CATALOG_IMAGE_MAX_BYTES, detectCatalogImage } from "@/lib/catalog-image-upload";
import { asciiDigits, normalizeRetailerPhone, retailerRegistration } from "@/lib/retailer-phone";
import { verifyRetailerSms } from "@/lib/retailer-sms-verify";
import { currentFieldAgent } from "@/lib/shop-field-agents";
import { prisma } from "@/lib/prisma";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const failure = (message: string) => ({ ok: false as const, message });
export async function sendFieldShopCode(phone: string) {
 if (!await currentFieldAgent()) return failure("صلاحية إضافة المحلات غير مفعّلة.");
 return requestRetailerCode("register", phone);
}
export async function enrollFieldShop(form: FormData) {
 const agentId = await currentFieldAgent();
 if (!agentId) return failure("صلاحية إضافة المحلات غير مفعّلة.");
 const text = (k: string) => { const value = form.get(k); return typeof value === "string" ? value.trim() : ""; };
 const number = (k: string) => text(k) ? Number(text(k)) : NaN;
 const rawPhone = text("phone");
 const phone = rawPhone.length <= 40 ? normalizeRetailerPhone(rawPhone) : null;
 const token = text("token"), code = asciiDigits(text("code"));
 const password = randomBytes(24).toString("base64url");
 const profile = retailerRegistration.safeParse({ name: text("name"), shopName: text("shopName"), city: text("city"), zone: text("zone"), address: text("address"), latitude: number("latitude"), longitude: number("longitude"), password });
 const file = form.get("photo");
 if (!profile.success || !phone || !/^[a-f0-9]{64}$/.test(token) || !/^\d{4,10}$/.test(code) || !file || typeof file === "string" || !file.size || file.size > CATALOG_IMAGE_MAX_BYTES) return failure("أكمل بيانات المحل والموقع والصورة وكود التحقق.");
 try {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectCatalogImage(bytes);
  if (!mime || (file.type && file.type !== mime)) return failure("صيغة صورة المحل غير مدعومة.");
  const tokenHash = digest(token);
  const [challenge] = await prisma.$queryRaw<{ verificationSid: string | null }[]>`UPDATE "RetailerSmsChallenge" SET "attempts" = "attempts" + 1 WHERE "phone" = ${phone} AND "purpose" = 'register' AND "tokenHash" = ${tokenHash} AND "expiresAt" > NOW() AND "attempts" < 5 RETURNING "verificationSid"`;
  if (!challenge?.verificationSid || !await verifyRetailerSms("register", phone, challenge.verificationSid, code)) return failure("الكود غير صالح أو انتهت صلاحيته.");
  const { name, shopName, city, zone, address, latitude, longitude } = profile.data;
  const email = `shop-${randomUUID()}@retailer.invalid`;
  const passwordHash = await hash(password, 12);
  const activationDigest = await hash(password, 12);
  await prisma.$transaction(async tx => {
   const [grant] = await tx.$queryRaw<{ userId: string }[]>`SELECT "userId" FROM "ShopFieldAgent" WHERE "userId" = ${agentId} AND "enabled" FOR UPDATE`;
   if (!grant) throw new Error("grant unavailable");
   if (await tx.$executeRaw`DELETE FROM "RetailerSmsChallenge" WHERE "phone" = ${phone} AND "purpose" = 'register' AND "tokenHash" = ${tokenHash} AND "expiresAt" > NOW()` !== 1) throw new Error("challenge unavailable");
   const old = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE regexp_replace(translate("phone", '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^0-9]', '', 'g') IN (${phone.slice(1)}, ${"00" + phone.slice(1)}, ${"0" + phone.slice(4)}, ${phone.slice(4)}) LIMIT 1`;
   if (old.length) throw new Error("duplicate phone");
   const user = await tx.user.create({ data: { name, phone, email, passwordHash, passwordChangeRequired: true, role: "RETAILER", retailerStore: { create: { shopName, city, zone, address } } }, select: { id: true, retailerStore: { select: { id: true } } } });
   if (!user.retailerStore) throw new Error("store missing");
   await tx.$executeRaw`INSERT INTO "RetailerPhoneAccount" ("phone", "userId", "latitude", "longitude") VALUES (${phone}, ${user.id}, ${latitude}, ${longitude})`;
   await tx.$executeRaw`INSERT INTO "ShopFieldEnrollment" ("storeId", "agentId", "photo", "mime", "activationDigest") VALUES (${user.retailerStore.id}, ${agentId}, ${bytes}, ${mime}, ${activationDigest})`;
  });
  revalidatePath("/driver/shops");
  revalidatePath("/admin/shop-enrollment");
  return { ok: true as const, email, password };
 } catch { return failure("تعذّر حفظ المحل. تحقق أن الرقم غير مستخدم، أو اطلب كودًا جديدًا."); }
}
