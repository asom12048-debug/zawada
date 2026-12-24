# نشر زوادة

## المتطلبات
- بيئة staging مستقلة ومطابقة للإنتاج.
- Linux host مخصص، Node.js بالإصدار المعتمد في المشروع، npm، وخدمة systemd.
- PostgreSQL مع TLS وحساب runtime محدود الصلاحيات وحساب مستقل للترحيلات.
- Redis REST متوافق مع EVAL وحدود المعدل الموزعة، خلف ingress موثوق يعيد كتابة عنوان IP.
- أسرار مستقلة من مدير أسرار، وعدم تخزينها في Git.
- نسخة احتياطية ناجحة واختبار استعادة حديث قبل أي ترحيل مؤثر.

## بناء حزمة الإصدار
1. اختر commit مدمجاً في `main` واجتاز جميع فحوص CI المطلوبة.
2. على build worker نظيف نفّذ `npm ci` و`npm run db:generate` و`npm run lint` و`npm run typecheck` و`npm run test:run` و`npm run build`.
3. احفظ مجلد الإصدار الناتج مع commit SHA وبصمة checksum، ولا تعِد بناء الحزمة بين staging وقرار الإنتاج.

## بوابة النشر
1. انقل حزمة الإصدار نفسها إلى مجلد إصدار جديد على خادم staging.
2. احقن أسرار runtime من secret manager عبر `/etc/zawada/staging.env` بصلاحيات `0600`. لا تضع `MIGRATION_DATABASE_URL` في ملف تشغيل التطبيق.
3. خذ نسخة احتياطية قابلة للاستعادة، وتحقق من قاعدة staging، ثم نفّذ `DEPLOY_TARGET=staging bash scripts/deploy-staging.sh` بعد مراجعة preflight.
4. فعّل خدمة systemd المبنية على `deploy/zawada.service.example` بعد مراجعة المستخدم والمسارات والصلاحيات.
5. وجّه TLS reverse proxy إلى التطبيق على loopback فقط.
6. نفّذ `STAGING_URL=https://staging.example.test bash scripts/staging-smoke.sh`، ثم اختبر تسجيل الدخول والأدوار والمخزون والطلبات والتحصيل وRTL والجوال.
7. لا تنشر إلى الإنتاج قبل موافقة بشرية موثقة واكتمال كل بنود `docs/LAUNCH_EVIDENCE_PACK.md`.

## متغيرات الإنتاج
راجع `.env.production.example`. يجب حقن القيم الحقيقية من مدير أسرار. يمنع استخدام القيم التجريبية أو كلمات المرور المشتركة. يجب تفعيل Redis الموزع وtrusted ingress قبل تحويل حركة المستخدمين.

## التراجع
- أوقف تحويل الحركة عند فشل readiness أو smoke.
- أعد توجيه systemd إلى مجلد الإصدار السابق بعد تقييم توافق قاعدة البيانات.
- لا تعكس migrations تلقائياً؛ استخدم forward-fix أو restore procedure معتمداً.
- احتفظ بسجلات النشر ومخرجات migrations وchecksum للإصدار.
