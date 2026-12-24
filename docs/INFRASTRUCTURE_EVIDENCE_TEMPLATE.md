# قالب تجميع أدلة البنية التحتية

استخدم نسخة مستقلة من هذا القالب لكل مرشح إصدار. لا تُدخل أسرارًا، كلمات مرور، رموز وصول، مفاتيح، connection strings، بيانات عملاء، أو لقطات غير منقحة.

## تعليمات الاستخدام

1. انسخ القالب إلى سجل إصدار باسم يتضمن رقم الإصدار أو التاريخ.
2. عيّن مالكًا لكل قسم.
3. أرفق رابطًا أو لقطة شاشة منقحة أو سجلًا منقحًا لكل ادعاء.
4. سجّل وقت الالتقاط واسم البيئة ومزود الخدمة.
5. اترك الحالة `غير مثبت` حتى يراجع شخص آخر الدليل.
6. لا تستخدم توثيق المستودع وحده لإثبات إعدادات مزود البنية التحتية.

## قواعد قبول الدليل

الحالات المسموحة:

- `غير مثبت`: لا يوجد دليل أو الدليل غير كافٍ.
- `قيد المراجعة`: تم إرفاق دليل ولم يُراجع بعد.
- `مقبول`: راجع شخص آخر الدليل وطابق المتطلب.
- `مرفوض`: الدليل يثبت أن الضابط غير مطبق أو غير كافٍ.
- `غير منطبق`: مع سبب وموافقة موثقة.

يجب أن يحتوي كل دليل على:

- البيئة: staging أو production.
- المزود والخدمة.
- وقت الالتقاط بتوقيت UTC.
- رابط أو مسار artifact.
- وصف ما يثبته الدليل تحديدًا.
- وصف التنقيح الذي تم قبل الإرفاق.
- اسم المراجع ووقت المراجعة.

---

## تعريف مرشح الإصدار

- الإصدار:
- Git commit:
- Native release artifact location:
- Immutable release artifact checksum:
- Staging URL:
- Production URL:
- نافذة الإطلاق:
- مسؤول الإصدار:
- مراجع الهندسة:
- مراجع الأمن:
- مراجع العمليات:
- مالك المنتج:

## سجل الأدلة المختصر

| ID | المجال | المتطلب | البيئة | الحالة | المالك | رابط الدليل | وقت الالتقاط UTC | المراجع |
|---|---|---|---|---|---|---|---|---|
| INF-01 | GitHub | حماية `main` والفحوص المطلوبة | production | غير مثبت |  |  |  |  |
| INF-02 | Secrets | الأسرار محفوظة في secret manager | production | غير مثبت |  |  |  |  |
| INF-03 | Database | فصل runtime وmigration roles | staging/production | غير مثبت |  |  |  |  |
| INF-04 | Database | TLS موثوق مع hostname verification | staging/production | غير مثبت |  |  |  |  |
| INF-05 | Delivery | staging يستخدم release artifact checksum المرشح | staging | غير مثبت |  |  |  |  |
| INF-06 | Journeys | رحلات الأدوار الحرجة ناجحة | staging | غير مثبت |  |  |  |  |
| INF-07 | Security | distributed rate limiting فعال | staging/production | غير مثبت |  |  |  |  |
| INF-08 | Observability | logs وmetrics وalerts فعالة | production | غير مثبت |  |  |  |  |
| INF-09 | Recovery | backups مشفرة وrestore drill ناجح | production | غير مثبت |  |  |  |  |
| INF-10 | Recovery | rollback rehearsal موثق | staging | غير مثبت |  |  |  |  |
| INF-11 | Performance | load test وp95/p99 وتشبع DB | staging | غير مثبت |  |  |  |  |
| INF-12 | Identity | MFA للهويات الحساسة | production | غير مثبت |  |  |  |  |
| INF-13 | Security | مراجعة أمنية مكتملة | staging/production | غير مثبت |  |  |  |  |
| INF-14 | Product | موافقة مالك المنتج | staging | غير مثبت |  |  |  |  |

---

## INF-01: حماية المستودع

- البيئة: GitHub production repository
- رابط ruleset أو branch protection:
- [ ] التغييرات عبر Pull Request فقط.
- [ ] اعتماد واحد على الأقل.
- [ ] إسقاط الاعتمادات القديمة بعد تعديل PR.
- [ ] حل المحادثات مطلوب.
- [ ] force push محظور.
- [ ] حذف `main` محظور.
- [ ] الفحوص المطلوبة مضبوطة على الأسماء الحالية.
- الفحوص المطلوبة الظاهرة:
- لقطة شاشة منقحة:
- وقت الالتقاط UTC:
- المراجع:
- ملاحظات:

## INF-02: Secret manager

- المزود والخدمة:
- البيئة:
- [ ] `AUTH_SECRET` موجود.
- [ ] `ZAWADA_DATABASE_URL` موجود.
- [ ] `ZAWADA_MIGRATION_DATABASE_URL` موجود ومتاح لعملية النشر فقط.
- [ ] لا تظهر قيم الأسرار في الدليل.
- [ ] توجد سياسة تدوير أو تاريخ مراجعة.
- رابط صفحة الإعداد بعد حجب القيم:
- لقطة شاشة منقحة:
- وصف صلاحيات الوصول:
- وقت الالتقاط UTC:
- المراجع:

## INF-03: أدوار PostgreSQL وصلاحياتها

- مزود PostgreSQL:
- اسم البيئة:
- runtime role identifier المنقح:
- migration role identifier المنقح:
- رابط أو سجل منقح لأوامر فحص الصلاحيات:
- [ ] الدوران منفصلان.
- [ ] runtime لا يملك صلاحيات schema migration.
- [ ] migration role لا يستخدم وقت تشغيل التطبيق.
- [ ] الحسابات ليست superuser.
- وقت الالتقاط UTC:
- المراجع:
- ملاحظات:

## INF-04: PostgreSQL TLS

- endpoint منقح:
- CA source:
- ssl mode:
- hostname verification result:
- رابط إعداد المزود أو سجل اتصال منقح:
- [ ] الاتصال مشفر.
- [ ] الشهادة موثوقة.
- [ ] hostname verification مفعّل.
- وقت الالتقاط UTC:
- المراجع:

## INF-05: تطابق صورة staging والإنتاج

- Git commit:
- release artifact identifier:
- immutable digest:
- staging deployment ID:
- رابط نشر staging:
- [ ] تم النشر باستخدام digest وليس tag متغيرًا فقط.
- [ ] لم يُعاد بناء الصورة بين staging وقرار الإنتاج.
- [ ] digest يطابق commit المرشح.
- وقت الالتقاط UTC:
- المراجع:

## INF-06: رحلات staging الحرجة

لكل رحلة، أرفق رابط تشغيل أو artifact منقح.

| الرحلة | النتيجة | رابط الدليل | وقت التشغيل UTC | ملاحظات |
|---|---|---|---|---|
| ADMIN: تسجيل الدخول والصلاحيات | غير مثبت |  |  |  |
| ACCOUNTANT: التقارير/العمليات المسموحة | غير مثبت |  |  |  |
| DRIVER: الوصول المقيد ومسار التوصيل | غير مثبت |  |  |  |
| RETAILER: الكتالوج والسلة والطلب | غير مثبت |  |  |  |
| Unauthorized access boundaries | غير مثبت |  |  |  |
| العربية وRTL على سطح المكتب | غير مثبت |  |  |  |
| العربية وRTL على الهاتف | غير مثبت |  |  |  |
| Liveness `/api/health?mode=live` | غير مثبت |  |  |  |
| Readiness `/api/health` | غير مثبت |  |  |  |

- المراجع:
- العيوب المفتوحة:

## INF-07: Distributed rate limiting

- المزود أو shared store:
- النهايات المحمية:
- السياسة والحدود:
- دليل التوزيع على أكثر من instance:
- دليل استجابة التجاوز:
- رابط dashboard أو إعداد منقح:
- وقت الالتقاط UTC:
- المراجع:

## INF-08: المراقبة والتنبيهات

- مزود logs:
- مزود metrics:
- مزود error tracking:
- روابط dashboards:
- [ ] repeated authentication failures alert.
- [ ] authorization denials alert.
- [ ] financial conflicts alert.
- [ ] migration failures alert.
- [ ] readiness failures alert.
- [ ] database latency/saturation alert.
- قناة التصعيد:
- on-call owner:
- دليل اختبار تنبيه غير مدمر:
- وقت الالتقاط UTC:
- المراجع:

## INF-09: النسخ الاحتياطي والاستعادة

- مزود النسخ الاحتياطي:
- التشفير:
- الجدول:
- retention:
- آخر نسخة ناجحة:
- restore drill environment:
- restore drill start/end UTC:
- RPO المقاس:
- RTO المقاس:
- فحوص سلامة البيانات بعد الاستعادة:
- رابط سجل التمرين المنقح:
- المراجع:

## INF-10: تمرين التراجع

- بيئة التمرين:
- digest الحالي:
- digest السابق:
- سبب المحاكاة:
- الخطوات المنفذة:
- نتيجة readiness بعد التراجع:
- [ ] لم يتم عكس migrations التاريخية تلقائيًا.
- [ ] تم استخدام forward-fix أو restore procedure عند الحاجة.
- رابط السجل المنقح:
- وقت البدء/الانتهاء UTC:
- المراجع:

## INF-11: اختبار الحمل

- الأداة والإصدار:
- السيناريو:
- مدة التشغيل:
- عدد المستخدمين/الطلبات المتوقع:
- p50:
- p95:
- p99:
- معدل الأخطاء:
- throughput:
- CPU peak:
- memory peak:
- DB connections peak:
- DB CPU/storage/IO saturation:
- رابط التقرير:
- معايير القبول والنتيجة:
- المراجع:

## INF-12: MFA والهوية

- مزود الهوية:
- نطاق الحسابات المشمولة:
- دليل MFA للمحافظين على المستودع:
- دليل MFA للهويات الإنتاجية الحساسة:
- دليل break-glass policy دون كشف بيانات الحساب:
- وقت الالتقاط UTC:
- المراجع:

## INF-13: مراجعة الأمن

| المجال | الحالة | رابط التقرير/الدليل | المخاطر المفتوحة | المراجع |
|---|---|---|---|---|
| Authorization | غير مثبت |  |  |  |
| Session management | غير مثبت |  |  |  |
| File upload/receipt handling | غير مثبت |  |  |  |
| Business logic | غير مثبت |  |  |  |
| Secrets exposure | غير مثبت |  |  |  |
| Dependency/code scanning | غير مثبت |  |  |  |

- المخاطر المقبولة ومن وافق عليها:
- عناصر تمنع الإطلاق:

## INF-14: موافقة المنتج

| المجال | الحالة | رابط الدليل | الملاحظات | الموافق |
|---|---|---|---|---|
| الطلبات | غير مثبت |  |  |  |
| المخزون | غير مثبت |  |  |  |
| العمليات المالية والاسترداد النقدي | غير مثبت |  |  |  |
| التوصيل | غير مثبت |  |  |  |
| العربية وRTL | غير مثبت |  |  |  |
| الخصوصية | غير مثبت |  |  |  |
| الدعم والتشغيل | غير مثبت |  |  |  |

---

## سجل التنقيح

| Artifact | البيانات المحجوبة | من نفذ التنقيح | من راجع التنقيح | الوقت UTC |
|---|---|---|---|---|
|  |  |  |  |  |

## المخاطر والاستثناءات

| ID | الوصف | التأثير | الاحتمال | المعالجة | المالك | الموعد | حالة القبول |
|---|---|---|---|---|---|---|---|
|  |  |  |  |  |  |  |  |

## قرار GO/NO-GO

- القرار: `غير محدد`
- وقت القرار UTC:
- Git commit:
- Release artifact checksum:
- الأدلة المرفوضة أو الناقصة:
- المخاطر المقبولة:
- شروط المتابعة بعد الإطلاق:

الموافقات:

- Product owner:
- Engineering:
- Security:
- Operations:

## سجل ما بعد الإطلاق

- وقت الإطلاق UTC:
- deployment ID:
- commit:
- release artifact checksum:
- migration result:
- readiness result:
- smoke test result:
- alerts triggered:
- incidents:
- rollback required: yes/no
- رابط post-release review:
