# زوادة

منصة عربية RTL لإدارة توزيع السلع سريعة الاستهلاك، مبنية باستخدام Next.js وPrisma وPostgreSQL.

## التشغيل المحلي دون حاويات
1. ثبّت Node.js وnpm وPostgreSQL محليًا، وشغّل خدمة PostgreSQL من مدير الخدمات في نظامك. تأكد من جاهزيتها باستخدام `pg_isready -h 127.0.0.1 -p 5432`.
2. أنشئ قاعدة بيانات **محلية منفصلة للتطوير فقط** ومستخدم PostgreSQL بصلاحيات مناسبة لها. لا تستخدم قاعدة الإنتاج أو بيانات اعتمادها.
3. انسخ `.env.example` إلى `.env` وأدخل قيمًا محلية غير إنتاجية. اضبط `ZAWADA_DATABASE_URL` و`ZAWADA_MIGRATION_DATABASE_URL` على قاعدة التطوير المحلية وأدوارها المنفصلة، مثل `postgresql://zawada_dev:<local-password>@127.0.0.1:5432/zawada_demo?schema=public` و`postgresql://zawada_migrator:<local-password>@127.0.0.1:5432/zawada_demo?schema=public` مع استبدال القيم التجريبية ببياناتك المحلية. لا تستخدم كلمة المرور المعروضة حرفيًا.
4. ثبّت الحزم: `npm ci`.
5. طبّق قاعدة بيانات التطوير فقط: `npm run db:deploy`.
6. إذا احتجت بيانات تجريبية، فعّل `ALLOW_DEMO_SEED=true` وضع كلمة مرور محلية فريدة في `DEMO_SEED_PASSWORD` لقاعدة `_demo` أو `_test` فقط، ثم نفّذ `npm run db:seed`. أعد `ALLOW_DEMO_SEED=false` بعد ذلك.
7. شغّل التطبيق: `npm run dev`.

> بيانات seed مخصصة للتطوير والاختبار فقط. يمنع تشغيلها أو استخدام كلمات مرورها في الإنتاج. لا تشغّل أوامر الترحيل أو seed على قاعدة إنتاجية ضمن خطوات التطوير المحلية.

## التحقق
- `npm run verify`
- `npm run test:coverage`
- `npm run test:db` (يتطلب قاعدة اختبار PostgreSQL معزولة وإعداد متغيرات البيئة المناسبة)
- `npm run verify:build`

تستخدم فحوص PostgreSQL على GitHub Actions خادم PostgreSQL أصليًا على runner مؤقت، دون خدمة Docker. تبقى فحوص TypeScript والوحدات وAPI والبناء وPlaywright والترحيلات وCodeQL وGitleaks والانحدار البصري مفعّلة.

## الإنتاج
- مثال البيئة: [`.env.production.example`](.env.production.example)
- النشر: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- النسخ والاستعادة: [`docs/BACKUP_RESTORE.md`](docs/BACKUP_RESTORE.md)
- الاستجابة للحوادث: [`docs/INCIDENT_RESPONSE.md`](docs/INCIDENT_RESPONSE.md)
- قائمة الإصدار: [`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md)
- الأمان: [`SECURITY.md`](SECURITY.md)
- Prisma: [`docs/PRISMA7.md`](docs/PRISMA7.md)

## قواعد الأمان
- لا تخزن أسرار الإنتاج في Git.
- استخدم حساب تطبيق محدود الصلاحيات وحسابًا مستقلًا للترحيلات.
- غيّر `AUTH_SECRET` وكلمات المرور بين البيئات.
- لا تحذف السجلات المالية أو التشغيلية التاريخية لإصلاح الحالات.
- لا تنشر قبل نجاح الفحوص المطلوبة والتحقق في staging.
