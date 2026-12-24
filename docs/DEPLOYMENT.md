# نشر زوادة

يعتمد المشروع على Node.js وNext.js وPostgreSQL مباشرة تحت Linux/systemd. لا يستخدم Docker أو Compose، ولا يتصل بحسابات مزودين قديمة.

## المتطلبات
- بيئة staging مستقلة ومطابقة للإنتاج.
- Linux host مع إصدار Node.js المعتمد في المشروع وnpm وsystemd.
- PostgreSQL جديد مع TLS وحساب runtime محدود الصلاحيات وحساب منفصل للترحيلات. في الإنتاج استخدم `ZAWADA_DATABASE_URL` و`ZAWADA_MIGRATION_DATABASE_URL` فقط؛ قيم `DATABASE_URL` و`MIGRATION_DATABASE_URL` القديمة يتم تجاهلها.
- مدير أسرار مستقل؛ لا تحفظ كلمات المرور أو tokens في Git.
- TLS reverse proxy موثوق يكتب عنوان العميل الصحيح في `x-real-ip`.
- مزود rate-limit جديد اختياري للتشغيل المحلي، لكنه **شرط للإنتاج**: يجب أن يطبق عقد Redis-compatible REST EVAL ويُضبط عبر `DISTRIBUTED_RATE_LIMIT_REST_URL` و`DISTRIBUTED_RATE_LIMIT_REST_TOKEN`.
- خدمات SMS والبريد غير مربوطة في هذه النسخة. لا تفعّل التسجيل عبر الرسائل أو الاستعادة الذاتية قبل تركيب مزود جديد ومراجعته.

## بناء حزمة الإصدار
1. اختر commit مدمجاً في `main` واجتاز جميع فحوص CI المطلوبة.
2. على build worker نظيف نفّذ `npm ci` و`npm run db:generate` و`npm run lint` و`npm run typecheck` و`npm run test:run` و`npm run build`.
3. أمر البناء ينشئ Next.js standalone server وينسخ إليه `.next/static` و`public` تلقائياً؛ شغّل الحزمة من `.next/standalone/server.js` عبر `npm run start` أو systemd.
4. احفظ حزمة الإصدار مع commit SHA وبصمة checksum؛ لا تعِد بناءها بين staging والإنتاج.

## النشر إلى staging
1. جهّز قاعدة staging جديدة مستقلة، بأدوار runtime وmigration منفصلة، وTLS.
2. أنشئ `/etc/zawada/staging.env` بصلاحيات `0600` وحقن الأسرار الجديدة من مدير الأسرار. ضع `ZAWADA_DATABASE_URL` و`AUTH_SECRET` وبيانات مزود rate-limit الجديد فقط في بيئة التطبيق؛ لا تضع `ZAWADA_MIGRATION_DATABASE_URL` في بيئة تشغيل التطبيق، بل اجعله متاحاً لعملية النشر فقط.
3. راجع النسخ الاحتياطية والترحيلات، ثم نفّذ `DEPLOY_TARGET=staging bash scripts/deploy-staging.sh`.
4. شغّل التطبيق كمستخدم Linux غير root عبر `deploy/zawada.service.example` بعد مراجعة المستخدم والمسارات.
5. اجعل التطبيق يستمع على loopback فقط خلف TLS reverse proxy.
6. نفّذ فحوص `/api/health?mode=live` و`/api/health`، ثم اختبر الدخول والأدوار والمخزون والطلبات والتحصيل والتسليم وواجهات RTL والجوال.
7. سجّل SHA وبصمة الحزمة ونتائج الترحيلات ونتائج smoke test في `docs/LAUNCH_EVIDENCE_PACK.md`.

## الإعدادات الخارجية
- PostgreSQL: مطلوب لتشغيل التطبيق؛ استخدم قاعدة جديدة وأدواراً جديدة. لا تعِد استخدام بيانات اتصال قديمة.
- Distributed rate limiting: مطلوب للإنتاج فقط، ويجب أن يكون backend جديداً ومشتركاً بين جميع نسخ التطبيق. عند غيابه أو تعطله، يفشل التطبيق مغلقاً ويرجع 503 لطلبات الدخول والتعديل.
- SMS والبريد: غير متصلين. التسجيل الذاتي بالرسائل والاستعادة الذاتية معطلان إلى حين إضافة adapters جديدة.
- خرائط: الروابط تفتح موقع الخرائط عند اختيار المستخدم فقط؛ لا يوجد API key أو حساب خرائط مربوط بالتطبيق.

## التراجع
- أوقف تحويل الحركة عند فشل readiness أو smoke.
- أعد تشغيل مجلد الإصدار السابق بعد تقييم توافق قاعدة البيانات.
- لا تعكس migrations تلقائياً؛ استخدم forward-fix أو restore procedure معتمداً.
- احتفظ بسجلات النشر ونتائج الفحوص وبصمة الإصدار.
