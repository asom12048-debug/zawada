# زوادة | Staging على VPS باستخدام Docker

> **هذا دليل إعداد، وليس إثبات نشر.** لا تضع أسراراً في Git أو مخرجات CI، ولا تستخدم بيانات إنتاج حقيقية في staging.

## المتطلبات

- VPS محدث مع Docker Engine وDocker Compose plugin.
- نطاق staging وشهادة TLS صالحة خلف reverse proxy.
- PostgreSQL مستقل عن الإنتاج، مع TLS وشهادة موثوقة.
- دور runtime محدود الصلاحيات، ودور migrations منفصل لا يدخل حاوية التطبيق.
- حسابات تجريبية منفصلة للأدوار ADMIN وACCOUNTANT وDRIVER وRETAILER.

## 1. اختيار الإصدار وبناء الصورة

اختر commit من `main` اجتاز جميع فحوص CI. ابنِ الصورة من ذلك commit، وادفعها إلى registry خاص، ثم ثبّت digest الناتج:

```bash
export RELEASE_SHA="$(git rev-parse HEAD)"
docker build --pull -t "zawada-staging:$RELEASE_SHA" .
docker push "zawada-staging:$RELEASE_SHA"
docker inspect --format '{{index .RepoDigests 0}}' "zawada-staging:$RELEASE_SHA"
export ZAWADA_IMAGE="registry.example/zawada@sha256:<verified-digest>"
```

لا تستخدم `latest` أو tag متغيراً في staging أو الإنتاج. يجب تشغيل نفس digest الذي اجتاز اختبار الصورة.

## 2. إعداد الأسرار

أنشئ `/etc/zawada/staging.env` خارج المستودع بصلاحيات `0600`. يحتوي فقط على أسرار runtime مثل:

- `DATABASE_URL`: اتصال PostgreSQL عبر TLS بدور runtime محدود.
- `AUTH_SECRET`: قيمة عشوائية فريدة لا تقل عن 32 حرفاً.
- إعدادات Redis الموزعة وحدود المعدل.
- إعدادات تحقق التسجيل والاستعادة المناسبة لبيئة staging.

**لا تضع `MIGRATION_DATABASE_URL` داخل ملف runtime.** لا تمرر حساب migrations إلى حاوية التطبيق.

## 3. الترحيلات

قبل النشر، تحقق من أن قاعدة البيانات المستهدفة هي staging، وخذ نسخة احتياطية قابلة للاستعادة. نفّذ ترحيلات staging من جهاز النشر باستخدام الدور المخصص للترحيلات، ثم تحقق من readiness. لا تشغّل ترحيلات الإنتاج من هذا الدليل.

## 4. تشغيل التطبيق

```bash
docker compose -f deploy/staging.compose.yml config --quiet
docker compose -f deploy/staging.compose.yml up -d
docker compose -f deploy/staging.compose.yml ps
```

التطبيق يستمع على `127.0.0.1:3001` على المضيف فقط. وجّه reverse proxy إلى هذا المنفذ، ولا تعرض منفذ التطبيق مباشرة للإنترنت. الحاوية تعمل بمستخدم غير root، ونظام ملفات للقراءة فقط، وقدرات Linux محذوفة، وقيود PID وذاكرة مؤقتة محدودة.

## 5. فحوص الصحة

```bash
export STAGING_URL='https://staging.example.com'
bash scripts/staging-smoke.sh
```

يفرض السكربت HTTPS، ويرفض بيانات الاعتماد والمسارات والاستعلامات في عنوان الأساس، ويمنع التحويل إلى بروتوكول غير HTTPS. يجب أن ينجح كل من liveness وreadiness مع اتصال PostgreSQL.

بعدها نفّذ رحلات العمل الحرجة لكل دور، وتحقق من RTL والجوال، ومطابقة دفتر المخزون والنقد. سجل SHA وimage digest ونتائج الاختبارات في `docs/LAUNCH_EVIDENCE_PACK.md`.

## 6. التراجع

احتفظ بالـ digest السابق. عند فشل readiness، أعد تشغيل صورة التطبيق السابقة بعد تقييم توافق قاعدة البيانات. لا تعكس migrations التاريخية تلقائياً؛ اتبع خطة بيانات معتمدة وموثقة.
