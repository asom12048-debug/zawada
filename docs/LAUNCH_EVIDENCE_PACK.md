# حزمة أدلة جاهزية الإطلاق

> **قرار المراجعة الحالي: NO-GO للإنتاج.** نجاح CI لا يثبت جاهزية البنية التشغيلية. عند مراجعة `main` في `1b6b4c5`، كان الفرع غير محمي، ولم تُرفق أدلة تشغيل فعلية لبيئة Staging عبر مسار Node.js/systemd الأصلي، كما أن ترحيل NULL-lot ما زال محظوراً حتى إكمال preflight والنسخ والاستعادة وموافقة مالك البيانات. يعتمد المشروع تشغيل Node.js/PostgreSQL الأصلي دون Docker وفق `docs/deployment/NO_CONTAINER_MIGRATION.md`. التسليم الجزئي غير مدعوم، وإصلاح تسجيل الدخول الأول للمتاجر دُمج في PR #184، لكن يلزم اختبار رحلة onboarding على staging قبل الإنتاج. لا تغيّر القرار إلى GO قبل إرفاق أدلة فعلية وموافقات في الأقسام أدناه.


هذه الوثيقة هي سجل التنفيذ الرسمي لبوابة الإطلاق. لا توضع فيها أسرار أو بيانات شخصية أو سلاسل اتصال. أرفق روابط الإعدادات، تشغيلات CI، السجلات المنقحة، لقطات الشاشة، وسجلات التمارين فقط.

## تعريف الإصدار

- Git commit:
- Release artifact checksum:
- Staging URL:
- Production URL:
- Release owner:
- Reviewers:
- Target release window:

## 1. حماية المستودع

- [ ] `main` يقبل التغييرات عبر Pull Request فقط.
- [ ] مطلوب اعتماد واحد على الأقل مع إسقاط الاعتمادات القديمة بعد التعديل.
- [ ] مطلوب حل جميع المحادثات.
- [ ] منع force push وحذف الفرع.
- [ ] الفحوص المطلوبة: `verify`, `Gitleaks secret scan`, `CodeQL JavaScript/TypeScript`, `Pre-merge script smoke check`, `Production readiness gates`.
- Evidence:

## 2. الأسرار والهوية

- [ ] `AUTH_SECRET` موجود في secret manager وقيمته ليست placeholder.
- [ ] `ZAWADA_DATABASE_URL` خاص بدور runtime محدود الصلاحيات.
- [ ] `ZAWADA_MIGRATION_DATABASE_URL` خاص بدور migrations ولا يصل إليه التطبيق وقت التشغيل.
- [ ] MFA مفعّل للمحافظين على المستودع والهويات الإنتاجية الحساسة.
- [ ] لا توجد أسرار في repository variables أو الملفات أو السجلات.
- Evidence:

## 3. PostgreSQL

- [ ] فصل runtime role عن migration role.
- [ ] TLS مفعل باستخدام شهادة موثوقة والتحقق من hostname.
- [ ] تم تشغيل migration preflight قبل وبعد `scripts/deploy-production.sh`.
- [ ] لا توجد migrations في قاعدة البيانات غير موجودة في الإصدار.
- [ ] تم تسجيل تشبع الاتصالات، التخزين، CPU، وp95/p99 أثناء اختبار الحمل.
- Evidence:

## 4. Staging

- [ ] نشر نفس release artifact المطابق لـGit commit المرشح دون إعادة بناء.
- [ ] `/api/health?mode=live` يعيد 200.
- [ ] `/api/health` يعيد 200 مع اتصال قاعدة البيانات.
- [ ] نجحت رحلات ADMIN وACCOUNTANT وDRIVER وRETAILER الحرجة.
- [ ] تم اختبار تسجيل الدخول، حدود الصلاحيات، إنشاء الطلب، السلة، المخزون، والتقارير غير المدمرة.
- [ ] تم التحقق من العربية وRTL على سطح المكتب والهاتف.
- Evidence:

## 5. الأمن

- [ ] Distributed rate limiting مفعل للمصادقة والنهايات الحساسة عبر مزود جديد متوافق مع العقد الموثق، مع إثبات trusted ingress.
- [ ] مراجعة authorization وsession ورفع الملفات ومنطق الأعمال مكتملة.
- [ ] فحص الأسرار وCodeQL ناجحان على commit الإصدار.
- [ ] صفحات وبيانات demo غير متاحة في production.
- [ ] سجلات الأمن مركزية مع تنبيهات لمحاولات الدخول المتكررة ورفض الصلاحيات والتعارضات المالية.
- Evidence:

## 6. النسخ الاحتياطي والاستعادة

- [ ] النسخ الاحتياطية مشفرة ومجدولة.
- [ ] سياسات retention موثقة.
- [ ] تم تنفيذ restore drill إلى بيئة معزولة والتحقق من سلامة البيانات.
- [ ] تم تسجيل RPO وRTO الفعليين من التمرين.
- Evidence:

## 7. المراقبة والاستجابة

- [ ] Logs وmetrics وerror tracking وdashboards مفعلة.
- [ ] تنبيهات readiness وmigration failure وارتفاع الأخطاء وتباطؤ قاعدة البيانات مفعلة.
- [ ] on-call owner وقنوات التصعيد موثقة.
- [ ] runbook للحوادث وروابط dashboards متاحة للفريق.
- Evidence:

## 8. التراجع

- [ ] تم تنفيذ rollback rehearsal باستخدام release artifact سابق.
- [ ] لم يتم عكس migrations التاريخية تلقائيا.
- [ ] forward-fix أو restore procedure موثق ومعتمد.
- [ ] تم حفظ السجلات ومخرجات migrations أثناء التمرين.
- Evidence:

## 9. موافقة المنتج

- [ ] الطلبات.
- [ ] المخزون.
- [ ] العمليات المالية والاسترداد النقدي.
- [ ] التوصيل.
- [ ] العربية وRTL.
- [ ] الخصوصية والدعم.
- Evidence:

## 10. فصل وربط الخدمات الخارجية

- [ ] لا توجد مفاتيح أو endpoints لمزودي SMS أو البريد السابقين في إعدادات التطبيق.
- [ ] مزود rate-limit جديد مشترك ومختبر ومربوط عبر الإعدادات العامة، وليس بيانات حساب قديم.
- [ ] تم اختبار فشل المزود وغياب بيانات اعتماده، والتأكد من رفض طلبات المصادقة والتعديل بأمان.
- [ ] إذا تقرر تفعيل SMS أو البريد، تم إنشاء حسابات جديدة واختبار adapters في staging قبل التفعيل.
- [ ] لا يوجد تخزين كائنات خارجي قديم؛ الصور الحالية محفوظة في PostgreSQL حتى اعتماد خطة مستقلة.
- Evidence:

## قرار الإطلاق

- [ ] GO
- [ ] NO-GO

القرار:

المخاطر المقبولة:

الموافقات:

- Product owner:
- Engineering:
- Security:
- Operations:

## سجل ما بعد الإطلاق

- Release timestamp:
- Commit:
- Release artifact checksum:
- Migration result:
- Readiness result:
- Smoke test result:
- Incidents:
- Rollback required: yes/no
