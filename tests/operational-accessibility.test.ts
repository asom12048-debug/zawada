import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

function expectLiveFeedback(path: string) {
  const text = source(path);
  expect(text).toContain('aria-live="polite"');
  expect(text).toContain('"alert"');
  expect(text).toContain('"status"');
}

describe("إتاحة واجهات العمليات", () => {
  it("يحمي حالة تسجيل الخروج من التكرار ويعلن الانشغال", () => {
    const text = source("src/components/logout-button.tsx");
    expect(text).toContain('aria-busy={busy}');
    expect(text).toContain('disabled={busy}');
    expect(text).toContain('if(busy)return');
    expect(text).toContain('جارٍ تسجيل الخروج...');
  });

  it("يربط مساحة التوقيع بالتعليمات والحالة المعلنة", () => {
    const text = source("src/components/warehouse/signature-pad.tsx");
    expect(text).toContain('<fieldset className="signature-wrap">');
    expect(text).toContain('<legend>توقيع المستلم</legend>');
    expect(text).toContain('aria-describedby="signature-help signature-status"');
    expect(text).toContain('id="signature-status" role="status" aria-live="polite"');
    expect(text).toContain('tabIndex={0}');
    expect(text).toContain('disabled={!signed}');
    expect(text).toContain('لم يتم إدخال توقيع بعد');
    expect(text).toContain('تم التقاط التوقيع بنجاح');
  });

  it("يميز نجاح إنشاء المستودع عن الخطأ لقارئات الشاشة", () => {
    const text = source("src/components/warehouse/warehouse-create-form.tsx");
    expect(text).toContain('aria-busy={busy}');
    expect(text).toContain('role={feedback.tone==="error"?"alert":"status"}');
    expect(text).toContain('aria-live="polite"');
    expect(text).toContain('disabled={busy}');
  });

  it("يعلن رسائل التجهيز والتحميل حسب النتيجة", () => {
    expectLiveFeedback("src/components/warehouse/fulfillment-board.tsx");
    expectLiveFeedback("src/components/warehouse/loading-delivery-board.tsx");
  });

  it("يربط حقول البحث في لوحات التشغيل بتسميات صريحة", () => {
    const fulfillment = source("src/components/warehouse/fulfillment-board.tsx");
    expect(fulfillment).toContain('htmlFor="fulfillment-search"');
    expect(fulfillment).toContain('id="fulfillment-search"');
    const delivery = source("src/components/warehouse/loading-delivery-board.tsx");
    expect(delivery).toContain('htmlFor="delivery-search"');
    expect(delivery).toContain('id="delivery-search"');
  });

  it("يوفر تسميات صريحة لحقول إثبات التسليم", () => {
    const text = source("src/components/warehouse/loading-delivery-board.tsx");
    for (const field of ["driver", "recipient", "amount", "proof"]) {
      expect(text).toContain(`htmlFor={\`${field}-\${card.orderId}\`}`);
      expect(text).toContain(`id={\`${field}-\${card.orderId}\`}`);
    }
    expect(text).toContain('role="group" aria-label="طريقة الدفع"');
    expect(text).toContain("<strong>نقدًا</strong>");
    expect(text).toContain('alt="معاينة صورة إثبات التسليم"');
  });

  it("يمنع إرسال عمليات التشغيل المتكررة أثناء الانشغال", () => {
    for (const path of [
      "src/components/driver-actions.tsx",
      "src/components/driver-deposit.tsx",
      "src/components/pricing-form.tsx",
      "src/components/warehouse/goods-receipt-form.tsx",
      "src/components/warehouse/warehouse-create-form.tsx",
    ]) {
      expect(source(path)).toContain('disabled={');
    }
  });

  it("يستخدم تنبيهات مباشرة للأخطاء وحالات نجاح مهذبة", () => {
    const warehouse = source("src/components/warehouse/warehouse-create-form.tsx");
    expect(warehouse).toContain('role={feedback.tone==="error"?"alert":"status"}');
    const fulfillment = source("src/components/warehouse/fulfillment-board.tsx");
    expect(fulfillment).toContain('role={message.tone === "error" ? "alert" : "status"}');
    const delivery = source("src/components/warehouse/loading-delivery-board.tsx");
    expect(delivery).toContain('role={currentMessage.tone === "error" ? "alert" : "status"}');
  });

  it("يحدد الرابط النشط دلاليًا ويتيح تجاوز التنقل", () => {
    const text = source("src/components/shell.tsx");
    expect(text).toContain('className="skip-link"');
    expect(text).toContain('href="#main-content"');
    expect(text).toContain('aria-current={active ? "page" : undefined}');
    expect(text).toContain('id="main-content"');
    expect(text).toContain('tabIndex={-1}');
    expect(text).toContain('aria-label="التنقل الرئيسي"');
  });

  it("يحمي حالات الكتالوج الديناميكية بإعلانات مناسبة", () => {
    const text = source("src/components/retailer-store.tsx");
    expect(text).toContain('role="status" aria-live="polite" aria-busy="true"');
    expect(text).toContain('role="alert" aria-labelledby="catalog-error-title"');
    expect(text).toContain('aria-live="polite"');
    expect(text).toContain('aria-modal="true"');
    expect(text).toContain('aria-labelledby="cart-title"');
  });
});
