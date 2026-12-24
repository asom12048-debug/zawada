# دليل Prisma ORM 7 في زوادة

يستخدم المشروع Prisma ORM 7 وPostgreSQL مع `prisma-client` و`@prisma/adapter-pg`. التشغيل المحلي وCI يتمان دون حاويات. هذا الدليل يحافظ على أمثلة Prisma وTypeScript وVitest ويستبدل تعليمات الحاويات القديمة بخطوات تشغيل أصلية.

## البنية والحزم

- Schema: `prisma/schema.prisma`
- CLI: `prisma.config.ts`
- Generated client: `src/generated/prisma`
- Connection: `src/lib/prisma.ts`
- Migrations: `prisma/migrations`
- Seed: `prisma/seed.ts`

```json
{
  "dependencies": { "@prisma/client": "7", "@prisma/adapter-pg": "7", "pg": "8.16.3", "dotenv": "17.2.3" },
  "devDependencies": { "prisma": "7", "@types/pg": "8.15.6" }
}
```

أبقِ `prisma` و`@prisma/client` و`@prisma/adapter-pg` على إصدارات متوافقة من السلسلة الرئيسية نفسها.

## Schema وإعداد Prisma

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}
```

لا تضف `ZAWADA_DATABASE_URL` داخل `schema.prisma`؛ اقرأه من إعداد CLI:

```ts
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.ZAWADA_DATABASE_URL },
});
```

استخدم قاعدة PostgreSQL محلية معزولة، ولا تستخدم بيانات اعتماد الإنتاج:

```dotenv
ZAWADA_DATABASE_URL="postgresql://USER:LOCAL_PASSWORD@127.0.0.1:5432/zawada_dev?schema=public"
```

## إنشاء Prisma Client والاتصال

```bash
npm ci
npm run db:generate
npm run db:check-client
```

يعادل `db:generate` أمر `prisma generate`. شغّله بعد تغيير Schema أو تثبيت الحزم، ولا تعدّل `src/generated/prisma` يدويًا أو ترفعه إلى Git.

```ts
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const connectionString = process.env.ZAWADA_DATABASE_URL;
if (!connectionString) throw new Error("ZAWADA_DATABASE_URL is required");

const adapter = new PrismaPg({
  connectionString,
  connectionTimeoutMillis: 3_000,
  statement_timeout: 3_000,
  max: 10,
});

export const prisma = new PrismaClient({ adapter });
```

احتفظ بنسخة واحدة من Prisma Client أثناء التطوير لتقليل connection pools.

## الترحيلات وSeed

```bash
npm run db:generate
npm run db:deploy
npm run db:seed
```

يطبّق runner الداخلي ملفات `prisma/migrations` باستخدام `pg`، ويسجلها في `_AppMigration` ضمن معاملات. لإضافة ترحيل: عدّل Schema، أنشئ مجلد migration مرتبًا زمنيًا، أضف `migration.sql`، راجع القيود والفهارس، اختبر الترحيل على قاعدة اختبار، ثم ولّد Client واختبر البناء. لا تنفّذ `db:seed` على الإنتاج.

## البناء والفحوص دون حاويات

```bash
npm run db:generate
npm run typecheck
npm run test:run
npm run build
```

ابدأ PostgreSQL كخدمة أصلية في نظام التشغيل، واضبط `ZAWADA_DATABASE_URL` لقاعدة مناسبة. لا يحتاج البناء إلى تشغيل صورة حاوية. شغّل `npm run dev` للتطوير أو `npm run start` بعد البناء. راجع `README.md` و`docs/deployment/NO_CONTAINER_MIGRATION.md`.

## فحص الصحة

```text
GET /api/health?mode=live
GET /api/health
```

الأول Liveness للعملية دون استعلام قاعدة بيانات، والثاني Readiness عبر Prisma:

```sql
SELECT 1 AS health
```

يرجع `200` عند نجاح الاتصال و`503` عند الفشل أو المهلة، دون كشف تفاصيل الاتصال. يستخدم التطبيق `runtime = "nodejs"`.

## أكواد أخطاء Prisma

| الكود | المعنى | HTTP المقترح | الإجراء |
|---|---|---|---|
| `P1000` | فشل المصادقة | 503 | تحقق من بيانات الاتصال |
| `P1001` | قاعدة غير قابلة للوصول | 503 | تحقق من الخادم والمنفذ |
| `P1002` | مهلة الاتصال | 503 | افحص الشبكة والحمل |
| `P1003` | قاعدة غير موجودة | 503 | صحح اسم القاعدة |
| `P1012` | خطأ Schema | أثناء البناء | راجع التوليد |
| `P1017` | إغلاق الاتصال | 503 | افحص السجلات |
| `P2000` | قيمة طويلة | 400 | تحقق من طول الحقل |
| `P2001` | سجل غير موجود | 404 | راجع شروط البحث |
| `P2002` | تعارض فريد | 409 | راجع `meta.target` |
| `P2003` | مفتاح أجنبي | 409 | راجع السجل المرتبط |
| `P2004` | قيد قاعدة | 400/409 | راجع القيد |
| `P2005` | عدم تطابق نوع مخزن | 500 | افحص Schema drift |
| `P2006` | قيمة غير صالحة | 400 | صحح المدخل |
| `P2007` | تحقق قاعدة البيانات | 400 | راجع التحقق |
| `P2011` | NOT NULL | 400 | أرسل القيمة المطلوبة |
| `P2012` | قيمة مطلوبة مفقودة | 400 | راجع payload |
| `P2014` | تعارض علاقة | 409 | راجع العلاقة |
| `P2020` | خارج نطاق النوع | 400 | تحقق من النطاق |
| `P2021` | جدول غير موجود | 500 | طبّق الترحيلات |
| `P2022` | عمود غير موجود | 500 | طابق Schema وClient |
| `P2023` | بيانات غير متسقة | 500 | افحص البيانات |
| `P2024` | مهلة pool | 503 | راجع الاتصالات |
| `P2025` | مورد غير موجود | 404 | راجع المعرّف |
| `P2028` | Transaction API | 409/500 | راجع المعاملة |
| `P2029` | معاملات كثيرة | 400 | قسّم الدفعات |
| `P2033` | تجاوز signed 64-bit | 400 | استخدم BigInt |
| `P2034` | تعارض أو Deadlock | 409 | retry محدود |
| `P2037` | اتصالات كثيرة | 503 | راجع pool |

أنواع الأخطاء دون `Pxxxx`: `PrismaClientKnownRequestError` و`PrismaClientUnknownRequestError` و`PrismaClientInitializationError` و`PrismaClientValidationError`. لا ترسل `message` أو `meta` الخام إلى العميل. سجّل الكود والمعرّف التشخيصي بعد تنقيح البيانات الحساسة.

## مثال TypeScript: تحويل أخطاء Prisma إلى HTTP

```ts
import { Prisma } from "@/generated/prisma/client";

type ApiErrorBody = { error: string; retryable?: boolean };
type ApiErrorResult = { status: number; body: ApiErrorBody };

const prismaHttpMap: Record<string, ApiErrorResult> = {
  P1000: { status: 503, body: { error: "DATABASE_AUTH_FAILED", retryable: false } },
  P1001: { status: 503, body: { error: "DATABASE_UNREACHABLE", retryable: true } },
  P1002: { status: 503, body: { error: "DATABASE_TIMEOUT", retryable: true } },
  P2000: { status: 400, body: { error: "VALUE_TOO_LONG" } },
  P2002: { status: 409, body: { error: "UNIQUE_CONSTRAINT" } },
  P2003: { status: 409, body: { error: "FOREIGN_KEY_CONSTRAINT" } },
  P2011: { status: 400, body: { error: "NULL_CONSTRAINT" } },
  P2021: { status: 500, body: { error: "DATABASE_SCHEMA_MISMATCH" } },
  P2022: { status: 500, body: { error: "DATABASE_SCHEMA_MISMATCH" } },
  P2024: { status: 503, body: { error: "DATABASE_POOL_TIMEOUT", retryable: true } },
  P2025: { status: 404, body: { error: "RESOURCE_NOT_FOUND" } },
  P2034: { status: 409, body: { error: "TRANSACTION_CONFLICT", retryable: true } },
  P2037: { status: 503, body: { error: "DATABASE_CONNECTION_LIMIT", retryable: true } },
};

export function mapPrismaError(error: unknown): ApiErrorResult | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return prismaHttpMap[error.code] ?? {
      status: 500,
      body: { error: "DATABASE_REQUEST_FAILED" },
    };
  }
  if (error instanceof Prisma.PrismaClientValidationError) {
    return { status: 400, body: { error: "INVALID_DATABASE_INPUT" } };
  }
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return { status: 503, body: { error: "DATABASE_NOT_READY", retryable: true } };
  }
  if (error instanceof Prisma.PrismaClientUnknownRequestError) {
    return { status: 500, body: { error: "DATABASE_REQUEST_FAILED" } };
  }
  return null;
}
```

## استخدام المحوّل في Route Handler

```ts
import { mapPrismaError } from "@/lib/prisma-errors";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const product = await prisma.product.findUniqueOrThrow({
      where: { id },
    });
    return Response.json(product);
  } catch (error) {
    const mapped = mapPrismaError(error);
    if (mapped) return Response.json(mapped.body, { status: mapped.status });
    console.error("Unhandled product error", error);
    return Response.json({ error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
```

`P2025` الناتج عن `findUniqueOrThrow` يتحول إلى 404.

## `P2002` و`meta.target`

```ts
import { Prisma } from "@/generated/prisma/client";

function uniqueFields(error: Prisma.PrismaClientKnownRequestError): string[] {
  const target = error.meta?.target;
  return Array.isArray(target)
    ? target.filter((value): value is string => typeof value === "string")
    : [];
}

try {
  await prisma.user.create({ data: { email, name, passwordHash } });
} catch (error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const fields = uniqueFields(error);
    const publicCode = fields.includes("email") ? "EMAIL_ALREADY_EXISTS" : "UNIQUE_CONSTRAINT";
    return Response.json({ error: publicCode }, { status: 409 });
  }
  throw error;
}
```

لا تعتبر أسماء القيود الداخلية جزءًا من عقد API.

## `P2034`: إعادة محاولة محدودة

```ts
import { Prisma } from "@/generated/prisma/client";

const sleep = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export async function withTransactionRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 3,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
      if (!retryable || attempt === maxAttempts) throw error;
      const delayMs = 50 * 2 ** (attempt - 1) + Math.floor(Math.random() * 50);
      await sleep(delayMs);
    }
  }
  throw lastError;
}

const order = await withTransactionRetry(() =>
  prisma.$transaction(
    async (tx) => {
      // اقرأ الأسعار والرصيد وأنشئ الطلب داخل المعاملة نفسها.
      return tx.order.create({ data: orderData });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  ),
);
```

لا تعِد الطلبات الخارجية أو العمليات غير القابلة للتكرار. يجب استخدام `idempotencyKey` فريد لمنع تكرار الطلبات.

## مثال Vitest لإعادة المحاولة

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { withTransactionRetry } from "@/lib/prisma-errors";

function knownPrismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError(`Prisma test error: ${code}`, {
    code,
    clientVersion: "7.0.0-test",
  });
}

describe("withTransactionRetry", () => {
  beforeEach(() => { vi.useFakeTimers(); });

  it("يعيد المحاولة بعد P2034 ثم يعيد النتيجة عند النجاح", async () => {
    const operation = vi.fn<() => Promise<string>>()
      .mockRejectedValueOnce(knownPrismaError("P2034"))
      .mockRejectedValueOnce(knownPrismaError("P2034"))
      .mockResolvedValue("order-created");
    const resultPromise = withTransactionRetry(operation, 3);
    await vi.runAllTimersAsync();
    await expect(resultPromise).resolves.toBe("order-created");
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it("يتوقف بعد الحد الأقصى لمحاولات P2034", async () => {
    const operation = vi.fn<() => Promise<string>>()
      .mockRejectedValue(knownPrismaError("P2034"));
    const resultPromise = withTransactionRetry(operation, 3);
    const assertion = expect(resultPromise).rejects.toMatchObject({ code: "P2034" });
    await vi.runAllTimersAsync();
    await assertion;
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it("لا يعيد المحاولة لخطأ غير P2034", async () => {
    const operation = vi.fn<() => Promise<string>>()
      .mockRejectedValue(knownPrismaError("P2002"));
    await expect(withTransactionRetry(operation, 3)).rejects.toMatchObject({ code: "P2002" });
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
```

يستخدم `vi.runAllTimersAsync()` لتجنب الانتظار الفعلي؛ اختبر التزامن الحقيقي في PostgreSQL منفصلًا.

## مثال التحقق من جاهزية قاعدة البيانات

```ts
import { Prisma } from "@/generated/prisma/client";

export async function checkDatabaseReadiness() {
  try {
    await prisma.$queryRaw`SELECT 1 AS health`;
    return { ok: true as const };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientInitializationError) {
      console.error("Prisma initialization failed", {
        code: error.errorCode,
        clientVersion: error.clientVersion,
      });
      return { ok: false as const, reason: "DATABASE_NOT_READY" };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
      ["P1000", "P1001", "P1002", "P2024", "P2037"].includes(error.code)) {
      console.error("Database readiness failed", { code: error.code });
      return { ok: false as const, reason: "DATABASE_UNAVAILABLE" };
    }
    console.error("Unexpected readiness error");
    return { ok: false as const, reason: "DATABASE_CHECK_FAILED" };
  }
}
```

لا تسجل رابط قاعدة البيانات أو نص خطأ قد يحتوي أسرارًا.

## مثال التمييز بين Zod وPrisma

```ts
import { Prisma } from "@/generated/prisma/client";
import { ZodError } from "zod";

export function apiError(error: unknown) {
  if (error instanceof ZodError) {
    return Response.json(
      { error: "VALIDATION_ERROR", details: error.flatten() },
      { status: 400 },
    );
  }
  if (error instanceof Prisma.PrismaClientValidationError) {
    return Response.json({ error: "INVALID_DATABASE_INPUT" }, { status: 400 });
  }
  const mapped = mapPrismaError(error);
  if (mapped) return Response.json(mapped.body, { status: mapped.status });
  console.error("Unhandled API error", error);
  return Response.json({ error: "INTERNAL_ERROR" }, { status: 500 });
}
```

## اختبار المحوّل باستخدام Vitest

```ts
import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { mapPrismaError } from "@/lib/prisma-errors";

describe("mapPrismaError", () => {
  it("maps P2002 to 409", () => {
    const error = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
      code: "P2002", clientVersion: "7.0.0", meta: { target: ["email"] },
    });
    expect(mapPrismaError(error)).toEqual({
      status: 409, body: { error: "UNIQUE_CONSTRAINT" },
    });
  });
  it("maps P2024 to retryable 503", () => {
    const error = new Prisma.PrismaClientKnownRequestError("Connection pool timeout", {
      code: "P2024", clientVersion: "7.0.0",
    });
    expect(mapPrismaError(error)).toEqual({
      status: 503, body: { error: "DATABASE_POOL_TIMEOUT", retryable: true },
    });
  });
});
```

## استكشاف الأعطال دون حاويات

ابدأ بـ:

```bash
node --version
npm --version
npm ls prisma @prisma/client @prisma/adapter-pg pg
npm run db:generate
npm run typecheck
pg_isready -h 127.0.0.1 -p 5432
```

- `Cannot find module '@/generated/prisma/client'`: نفّذ `npm ci` ثم `npm run db:generate`، وتحقق من `src/generated/prisma/client.ts`.
- `Cannot find package 'prisma/config'`: تحقق من إصدار Prisma والتثبيت عبر `npm ls prisma`.
- `P1000`: راجع بيانات الدخول، واختبر اتصالًا محليًا عبر `psql -h 127.0.0.1 -U USER -d DATABASE -c 'SELECT 1'`.
- `P1001`: تحقق من تشغيل PostgreSQL و`PGHOST` و`PGPORT` و`ZAWADA_DATABASE_URL`.
- `P2025`: تحقق من المعرّف والملكية وتزامن الحذف.
- `P2002`: تحقق من البريد وSKU و`idempotencyKey` الفريد.
- `ZAWADA_DATABASE_URL is required`: تحقق من وجود `.env` في جذر المشروع دون طباعة قيمته.
- فشل الترحيلات: افحص `prisma/migrations` وجدول `_AppMigration`، ولا تسجل ترحيلًا فاشلًا على أنه ناجح.
- فشل Seed: تحقق من `upsert` والقيود الفريدة، ولا تستخدم بيانات الإنتاج.
- HTTP 503: افحص `GET /api/health?mode=live` و`GET /api/health`، وسجلات عملية Node.js وخدمة PostgreSQL.
- فشل Build: شغّل `npm run db:generate` ثم `npm run typecheck` ثم `npm test` ثم `npx next build`.
- فشل npm Registry: `npm config get registry` ثم `npm ping`.

لإرسال بلاغ دون أسرار أرفق إصدار Node وnpm وPrisma، وأول خطأ، ونظام التشغيل، ونتيجة فحص Liveness/Readiness. لا ترفق `AUTH_SECRET` أو `ZAWADA_DATABASE_URL` أو `ZAWADA_MIGRATION_DATABASE_URL` كاملًا.

## اختبار PostgreSQL و`P2034`

الاختبار `tests/integration/p2034-postgres.test.ts` يغطي تعارضات `Serializable`، والتوقف بعد ثلاث محاولات، وإعادة المحاولة دون فقد تحديث. شغّله على قاعدة `_test` معزولة ومجهزة بالترحيلات فقط:

```bash
RUN_DB_TESTS=true npx vitest run tests/integration/p2034-postgres.test.ts
```

يمكن تشغيل مجموعة اختبارات قاعدة البيانات باستخدام `npm run test:db` مع PostgreSQL محلي جاهز و`DATABASE_URL` لقاعدة اختبار محلية خاصة بأدوات الاختبار فقط؛ تشغيل التطبيق يستخدم `ZAWADA_DATABASE_URL`. لا تستخدم الإنتاج.

في GitHub Actions يستخدم `.github/workflows/p2034-postgres.yml` PostgreSQL 16 أصليًا على runner مؤقت مع `scripts/ci-start-postgres.sh`، بدل خدمة حاويات. يظل `RUN_DB_TESTS=true` وفحص Prisma Client والترحيلات واختبار التزامن مفعّلين. راجع ملف workflow نفسه لأي تغييرات لاحقة في الكاش أو خطوات التنفيذ.

## فحص بصمة Prisma Client والتغطية

ينشئ `npm run db:generate` ملف `src/generated/prisma/.client-manifest.json` ببصمة SHA-256 للمدخلات والمخرجات وإصدار Prisma. يتحقق `npm run db:check-client` من تطابق Schema و`prisma.config.ts` و`package.json` و`package-lock.json` و`tsconfig.json` وملفات Client. لا يكفي وجود `client.ts` وحده.

```bash
npx vitest run tests/prisma-client-fingerprint.test.ts --reporter=verbose
npm run test:coverage:prisma-fingerprint
npm run test:coverage:threshold-failure
```

يختبر ملف البصمة تعديل مخرجات Client وتغيير Schema وتبديل إصدار Prisma. يستخدم `vitest.fingerprint.config.ts` و`coverage.config.mjs` مع V8 وتقارير نصية وJSON وHTML، و`reportOnFailure`. الحدود: 75٪ للأسطر والعبارات، و70٪ للدوال والفروع. يفرض اختبار الحد الفاشل 100٪ مؤقتًا للتحقق من أن آلية الحدود تعمل، دون تعديل الحدود الأساسية. تحتفظ GitHub Actions بتقارير التغطية كـArtifacts؛ راجع `.github/workflows/ci.yml` و`.github/workflows/p2034-postgres.yml` للخطوات الحالية.

## شارات README والتوافق

يُحدّد إصدار Prisma وNode.js وPostgreSQL الفعلي من `package-lock.json` وملفات GitHub Actions، لا من وثائق قديمة أو وصف صورة حاوية. روابط حالة البناء والتغطية موجودة في README، ويجب تحديث أي شارة إصدار عند ترقية الاعتماديات. راجع وثائق PostgreSQL وNode.js وPrisma الرسمية للتحقق من توافق الإصدارات.

## تنظيف محلي آمن

لا تستخدم أوامر التنظيف على خادم إنتاج أثناء التشغيل:

```bash
rm -rf node_modules .next coverage src/generated/prisma
npm cache verify
npm ci
npm run db:generate
npm run typecheck
npm test
npm run build
```

لا تحذف `package-lock.json` في التنظيف الاعتيادي؛ يستخدمه `npm ci` للتثبيت المحدد. لا تحذف قواعد البيانات أو سجلات الترحيل لإصلاح مشكلة توليد Client.
