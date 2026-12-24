"use server";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { asciiDigits, normalizeRetailerPhone, retailerRegistration } from "@/lib/retailer-phone";
import { retailerSmsReady, startRetailerSms, verifyRetailerSms } from "@/lib/retailer-sms-verify";

type Purpose = "register" | "reset";
const digest = (text: string) => createHash("sha256").update(text).digest("hex");
const invalid = { ok: false as const, message: "تعذّر تأكيد الكود. تأكد منه أو اطلب كودًا جديدًا." };
const recoveryDisabled = { ok: false as const, message: "استعادة كلمة المرور عبر الرسائل متوقفة. تواصل مع الإدارة." };
const registrationDisabled = { ok: false as const, message: "التسجيل الذاتي غير متاح حاليًا. تواصل مع الإدارة أو مندوب مخوّل." };
const selfServiceRegistrationEnabled = () => process.env.RETAILER_SELF_REGISTRATION_ENABLED === "true";
const blocked = new Error("verification rate capped");
export async function requestRetailerCode(purpose: Purpose, input: string) {
  // Deny before database access or external SMS provider calls, including direct Server Action invocation.
  if (purpose === "reset") return recoveryDisabled;
  if (purpose !== "register" || typeof input !== "string" || input.length > 40) return { ok: false as const, message: "تحقق من رقم الهاتف." };
  // Explicit opt-in is required; configuring an SMS provider must never silently open public signup.
  if (!selfServiceRegistrationEnabled()) return registrationDisabled;
  const phone = normalizeRetailerPhone(input);
  if (!phone) return { ok: false as const, message: "أدخل رقم جوال فلسطيني بصيغة 059 أو 056 أو +970." };
  if (!retailerSmsReady("register")) return { ok: false as const, message: "خدمة الرسائل غير مفعّلة حاليًا." };
  const token = randomBytes(32).toString("hex");
  const tokenHash = digest(token);
  try {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`DELETE FROM "RetailerSmsLimit" WHERE "windowStart" < NOW() - INTERVAL '2 days'`;
      await tx.$executeRaw`DELETE FROM "RetailerSmsChallenge" WHERE "expiresAt" < NOW()`;
      for (const { key, seconds, max } of [{ key: "global:minute", seconds: 60, max: 20 }, { key: "global:day", seconds: 86400, max: 300 }, { key: `minute:${digest(phone)}`, seconds: 60, max: 1 }, { key: `day:${digest(phone)}`, seconds: 86400, max: 5 }]) {
        const n = await tx.$executeRaw`INSERT INTO "RetailerSmsLimit" AS l ("key", "windowStart", "count") VALUES (${key}, NOW(), 1) ON CONFLICT ("key") DO UPDATE SET "count" = CASE WHEN l."windowStart" <= NOW() - make_interval(secs => ${seconds}::double precision) THEN 1 ELSE l."count" + 1 END, "windowStart" = CASE WHEN l."windowStart" <= NOW() - make_interval(secs => ${seconds}::double precision) THEN NOW() ELSE l."windowStart" END WHERE l."count" < ${max}::int OR l."windowStart" <= NOW() - make_interval(secs => ${seconds}::double precision)`;
        if (!n) throw blocked;
      }
      await tx.$executeRaw`INSERT INTO "RetailerSmsChallenge" ("phone", "purpose", "tokenHash", "expiresAt") VALUES (${phone}, 'register', ${tokenHash}, NOW() + INTERVAL '10 minutes') ON CONFLICT ("phone", "purpose") DO UPDATE SET "tokenHash" = EXCLUDED."tokenHash", "verificationSid" = NULL, "expiresAt" = EXCLUDED."expiresAt", "attempts" = 0`;
    });
    const [account] = await prisma.$queryRaw<{ userId: string }[]>`SELECT "userId" FROM "RetailerPhoneAccount" WHERE "phone" = ${phone}`;
    if (!account) {
      const sid = await startRetailerSms("register", phone);
      if (sid) await prisma.$executeRaw`UPDATE "RetailerSmsChallenge" SET "verificationSid" = ${sid} WHERE "phone" = ${phone} AND "purpose" = 'register' AND "tokenHash" = ${tokenHash}`;
    }
    return { ok: true as const, token };
  } catch (error) {
    return { ok: false as const, message: error === blocked ? "تم بلوغ حد طلب الأكواد. حاول لاحقًا." : "تعذّر طلب الكود الآن. حاول لاحقًا." };
  }
}

async function approved(phone: string, token: string, rawCode: string) {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token) || typeof rawCode !== "string" || rawCode.length > 12) return null;
  const code = asciiDigits(rawCode.trim());
  if (!/^\d{4,10}$/.test(code)) return null;
  const tokenHash = digest(token);
  const [row] = await prisma.$queryRaw<{ verificationSid: string | null }[]>`UPDATE "RetailerSmsChallenge" SET "attempts" = "attempts" + 1 WHERE "phone" = ${phone} AND "purpose" = 'register' AND "tokenHash" = ${tokenHash} AND "expiresAt" > NOW() AND "attempts" < 5 RETURNING "verificationSid"`;
  return row?.verificationSid && await verifyRetailerSms("register", phone, row.verificationSid, code) ? tokenHash : null;
}

export async function registerRetailer(input: unknown, phoneInput: string, token: string, code: string) {
  // Enforce the same closed-by-default policy on direct Server Action invocation.
  if (!selfServiceRegistrationEnabled()) return registrationDisabled;
  if (!retailerSmsReady("register")) return { ok: false as const, message: "التسجيل عبر الرسائل غير متاح حاليًا. تواصل مع الإدارة أو مندوب مخوّل." };
  const parsed = retailerRegistration.safeParse(input);
  const phone = typeof phoneInput === "string" && phoneInput.length <= 40 ? normalizeRetailerPhone(phoneInput) : null;
  if (!parsed.success || !phone) return { ok: false as const, message: "تحقق من الاسم الرباعي، بيانات المحل، الإحداثيات وكلمة المرور." };
  const { name, shopName, city, zone, address, latitude, longitude, password } = parsed.data;
  try {
    const tokenHash = await approved(phone, token, code);
    if (!tokenHash) return invalid;
    const passwordHash = await hash(password, 12);
    await prisma.$transaction(async tx => {
      const consumed = await tx.$executeRaw`DELETE FROM "RetailerSmsChallenge" WHERE "phone" = ${phone} AND "purpose" = 'register' AND "tokenHash" = ${tokenHash} AND "expiresAt" > NOW()`;
      if (consumed !== 1) throw blocked;
      const existing = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE regexp_replace(translate("phone", '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^0-9]', '', 'g') IN (${phone.slice(1)}, ${"00" + phone.slice(1)}, ${"0" + phone.slice(4)}, ${phone.slice(4)}) LIMIT 1`;
      if (existing.length) throw blocked;
      const user = await tx.user.create({ data: { name, passwordHash, phone, email: `${randomUUID()}@retailer.invalid`, role: "RETAILER", retailerStore: { create: { shopName, city, zone, address } } }, select: { id: true } });
      await tx.$executeRaw`INSERT INTO "RetailerPhoneAccount" ("phone", "userId", "latitude", "longitude") VALUES (${phone}, ${user.id}, ${latitude}, ${longitude})`;
    });
    return { ok: true as const };
  } catch { return { ok: false as const, message: "تعذّر إنشاء الحساب. إذا كان الرقم مستخدمًا، جرّب تسجيل الدخول أو تواصل مع الإدارة." }; }
}

export async function resetRetailerPassword(_phoneInput: string, _token: string, _code: string, _input: unknown) {
  // No credential changes are allowed through the former SMS recovery action.
  return recoveryDisabled;
}
