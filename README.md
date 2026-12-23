# زوادة

منصة عربية RTL لإدارة توزيع السلع سريعة الاستهلاك، مبنية باستخدام Next.js وPrisma وPostgreSQL.

## التشغيل المحلي
1. انسخ `.env.example` إلى `.env` وأدخل قيمًا محلية غير إنتاجية.
2. شغّل PostgreSQL: `docker compose up -d`.
3. ثبّت الحزم: `npm ci`.
4. طبّق قاعدة البيانات: `npm run db:deploy`.
5. أدخل بيانات التطوير عند الحاجة فقط: `npm run db:seed`.
6. شغّل التطبيق: `npm run dev`.

> بيانات seed مخصصة للتطوير والاختبار فقط. يمنع تشغيلها أو استخدام كلمات مرورها في الإنتاج.

## التحقق
- `npm run verify`
- `npm run test:coverage`
- `npm run test:db`
- `npm run verify:build`

يشغّل GitHub Actions فحوص TypeScript والوحدات وAPI والبناء وPlaywright وPostgreSQL والترحيلات وCodeQL وGitleaks والانحدار البصري.

## الإنتاج
- مثال البيئة: [`.env.production.example`](.env.production.example)
- النشر: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- ترحيل الوسائط والرجوع: [`docs/MEDIA_MIGRATION_ROLLBACK.md`](docs/MEDIA_MIGRATION_ROLLBACK.md)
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
