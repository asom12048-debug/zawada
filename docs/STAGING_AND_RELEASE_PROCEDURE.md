# إجراء Staging والإطلاق

## حدود الأمان

- لا تستخدم بيانات إنتاج حقيقية في staging.
- لا تضع أسرارًا أو كلمات مرور في المستودع أو الأدلة.
- لا تستخدم demo seed في production.
- لا تنفذ rollback عبر عكس migrations التاريخية.
- لا توجّه حركة العملاء قبل نجاح readiness وsmoke tests.

## Staging

1. اختر commit مدمجًا في `main` وnative release artifact checksum غير قابل للتغيير.
2. احقن `AUTH_SECRET` و`ZAWADA_DATABASE_URL` و`ZAWADA_MIGRATION_DATABASE_URL` من secret manager. تأكد أن العنوانين يخصان قاعدة staging المعزولة وأن دور التشغيل منفصل عن دور الترحيل وأن TLS يتحقق من hostname.
3. مرّر `REQUIRE_DRIVER_DELIVERY_PROOF` و`DELIVERY_SIGNATURE_WAREHOUSE_GRANTS` من إعدادات staging نفسها التي ستُمرّر للتطبيق، وليس من قيم بديلة للفحص. استخدم artifact الترحيل المطابق للالتزام، مع اعتماديات lockfile المثبتة بما فيها `tsx`.
4. نفّذ `DEPLOY_TARGET=staging bash scripts/deploy-staging.sh` بدل استدعاء سكربت الإنتاج مباشرة. هذه نقطة دخول الترحيلات لـstaging: تتحقق أولًا من إعدادات التوقيع وتوقف التنفيذ عند الفشل، ثم تستدعي سلسلة التحقق والترحيل الحالية. لا تعتبر علامة `DEPLOY_TARGET` إثباتًا لهوية قاعدة البيانات.
5. بعد نجاح الخطوة السابقة، انشر native release artifact checksum نفسه إلى staging دون إعادة بناء عبر منصة النشر المعتمدة.
6. انتظر نجاح liveness ثم readiness.
7. نفّذ رحلات الأدوار الحرجة ومصفوفة [تنزيل التوقيع](staging-signature-download-matrix.md) عبر الوكيل الفعلي، وسجل الأدلة في `docs/LAUNCH_EVIDENCE_PACK.md`.
8. نفّذ اختبار الحمل وتمرين rollback وrestore drill في بيئات معزولة.

## Production

1. عقد مراجعة GO/NO-GO باستخدام حزمة الأدلة.
2. أكد نجاح جميع required checks على commit الإصدار.
3. أكد أن staging يستخدم native release artifact checksum نفسه.
4. شغل preflight ثم migrations بدور migrations فقط.
5. انشر native release artifact checksum دون إعادة بناء.
6. انتظر readiness قبل تحويل الحركة.
7. نفذ smoke tests غير مدمرة.
8. راقب الأخطاء والكمون وقاعدة البيانات والمصادقة والعمليات المالية.
9. سجل commit وdigest والوقت والمشغل ومخرجات migrations.

## شروط الإيقاف

أوقف الإطلاق إذا فشل أي مما يلي:

- environment validation، بما فيه فحص إعدادات توقيع staging.
- migration preflight أو deployment.
- liveness أو readiness.
- authorization boundary.
- critical role journey.
- backup/restore evidence.
- required monitoring or alerting.

## التراجع

- أوقف ترقية الحركة.
- أعد native release artifact checksum السابق فقط عندما تكون migrations متوافقة خلفيًا.
- استخدم forward-fix migration أو restore procedure معتمد عند الحاجة.
- احتفظ بالسجلات والمخرجات للتحليل اللاحق.
