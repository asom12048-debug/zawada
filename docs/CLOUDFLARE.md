# النشر على Cloudflare (الخطة المجانية)

## كيف يعمل
- الـ Worker العادي في المجانية له 10ms معالج لكل طلب، وتشفير كلمة المرور يحتاج مئات الأجزاء من الثانية.
  لذلك `cloudflare/worker.mjs` يمرر الطلب فقط، والتطبيق يعمل داخل Durable Object (30 ثانية معالج).
- قاعدة البيانات PostgreSQL خارجية (مثلاً Neon) ويتصل بها عبر Hyperdrive.
- حد محاولات الدخول يحتاج Redis بواجهة REST (مثلاً Upstash).
- تشغيل Node العادي (`npm run build && npm start`) لم يتغير.

## التجهيز مرة واحدة
1. أنشئ قاعدة في Neon وانسخ رابط الاتصال المباشر (بدون pooler).
2. أنشئ قاعدة Redis في Upstash وانسخ REST URL و REST TOKEN.
3. في Cloudflare: من Storage & Databases ثم Hyperdrive أنشئ اتصالاً برابط Neon، **وعطّل التخزين المؤقت (Caching)**، وانسخ الـ ID.
4. أنشئ API Token بقالب "Edit Cloudflare Workers"، وانسخ الـ Account ID.
5. في GitHub: Settings ثم Environments، أنشئ `production`، وأضف:

| النوع | الاسم | القيمة |
|---|---|---|
| Secret | `CLOUDFLARE_API_TOKEN` | من خطوة 4 |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | من خطوة 4 |
| Secret | `ZAWADA_MIGRATION_DATABASE_URL` | رابط Neon |
| Secret | `AUTH_SECRET` | ناتج `openssl rand -base64 48` |
| Secret | `DISTRIBUTED_RATE_LIMIT_REST_URL` | من Upstash |
| Secret | `DISTRIBUTED_RATE_LIMIT_REST_TOKEN` | من Upstash |
| Variable | `HYPERDRIVE_ID` | من خطوة 3 |
| Variable | `APP_URL` | `https://zawada.<حسابك>.workers.dev` أو دومينك، بدون `/` في الآخر |

لا تضع أي قيمة سرية داخل الملفات أو المحادثات.

## إذا كان المستودع مربوطاً بـ Workers Builds
افصله من لوحة Cloudflare: Workers ثم zawada ثم Settings ثم Builds ثم Disconnect.
إعداداته الافتراضية لا تبني هذا المشروع، وإبقاؤه يعني محاولة نشر مع كل دفع للكود. النشر يتم من GitHub Actions فقط.

## النشر
Actions ثم "Deploy to Cloudflare" ثم Run workflow من `main`. في أول مرة فعّل `run_migrations`.
**خذ نسخة احتياطية قبل أي migration على قاعدة فيها بيانات.**

## أول حساب مدير
مرة واحدة من جهازك، حسب [ADMIN_BOOTSTRAP.md](ADMIN_BOOTSTRAP.md). لا يوجد seed في الإنتاج.

## التحقق بعد النشر
1. افتح `/api/health` وتأكد أن `database` قيمتها `ok`.
2. سجّل دخول، وأنشئ طلباً تجريبياً، وغيّر كلمة المرور.
3. في لوحة Cloudflare راقب Logs بحثاً عن الخطأ 1102 (تجاوز المعالج) وأخطاء الاتصالات.

## التراجع
`npx wrangler rollback` يعيد النسخة السابقة من التطبيق، ولا يتراجع عن الـ migrations.

## حدود المجانية
تقريباً 100 ألف طلب يومياً للـ Workers، وحدود يومية منفصلة لمدة تشغيل الـ Durable Objects ولاستعلامات Hyperdrive.
تجاوزها يوقف الخدمة حتى اليوم التالي. راجع أسعار Cloudflare و Neon و Upstash قبل الإطلاق.

## التطوير المحلي
`npm run cf:preview` مع ملف `.dev.vars` (لا يُرفع إلى Git) ومتغير
`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`.
