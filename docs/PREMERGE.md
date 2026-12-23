# التحقق المحلي قبل الدمج

يعمل `npm run premerge:check` دون حاويات. يستخدم Node.js 22 وقاعدة PostgreSQL محلية معزولة، ثم ينفذ توليد Prisma، والترحيلات، وفحوص TypeScript والوحدات والتكامل والتغطية والبناء، واختبارات المتصفح عند تفعيلها، وفحوص استجابة HTTP الأمنية. يحتفظ بفحص Gitleaks المحلي إذا كان متاحًا، بينما يفرضه CI.

## المتطلبات

- Git وBash وNode.js 22 وnpm وcurl.
- PostgreSQL محلي يعمل وقاعدة اختبار **موجودة مسبقًا** باسم ينتهي بـ`_test`.
- `DATABASE_URL` يشير إلى قاعدة اختبار محلية على `localhost` أو `127.0.0.1` أو `::1` فقط.
- شجرة عمل نظيفة وفرع محدث بالنسبة إلى `origin/main`.

> لا توجه `DATABASE_URL` إلى الإنتاج. يرفض السكربت قواعد البيانات غير المحلية أو التي لا تنتهي بـ`_test`، ولا ينفذ `db:seed`.

## التشغيل

```bash
EXPECTED_BRANCH=my-branch DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:5432/zawada_premerge_test?schema=public' npm run premerge:check
```

استبدل `USER` و`PASSWORD` ببيانات اعتماد محلية، ولا تضع أسرارًا حقيقية في أوامر محفوظة أو في Git. افتراضيًا يتوقع السكربت الفرع `feature/security-contract-hardening`، لذا حدّد `EXPECTED_BRANCH` لفرعك.

لتعطيل اختبارات المتصفح محليًا فقط (دون تغيير CI):

```bash
RUN_E2E=0 EXPECTED_BRANCH=my-branch npm run premerge:check
```

لفرض وجود Gitleaks محليًا:

```bash
REQUIRE_GITLEAKS=1 EXPECTED_BRANCH=my-branch npm run premerge:check
```

## اختبار حواجز الفشل المبكرة

```bash
bash scripts/test-premerge-failures.sh
```

يختبر اختلاف الفرع، وعدم نظافة شجرة العمل، وإصدار Node.js غير المدعوم عبر `PREMERGE_SMOKE=1`، دون تشغيل الترحيلات أو اختبارات التطبيق. لا يتطلب تشغيل قاعدة بيانات في هذا النمط. يبقى تشغيل جميع فحوص GitHub Actions المطلوبة شرطًا قبل الدمج.
