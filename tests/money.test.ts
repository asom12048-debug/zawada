import { describe, expect, it } from "vitest";
import { D, money, netPrice, nis, pct } from "@/lib/money";

describe("الحسابات المالية", () => {
  it("يحسب السعر الصافي لخصم كسري دون float", () => {
    expect(netPrice("100", "3.5").toFixed(2)).toBe("96.50");
  });

  it("يحسب الكاشباك من السعر الصافي", () => {
    expect(pct("96.50", "2").toDecimalPlaces(4).toFixed(4)).toBe("1.9300");
  });

  it("يقرب المبالغ إلى منزلتين", () => {
    expect(money("10.005").toFixed(2)).toBe("10.01");
  });

  it("ينسق الشيكل", () => {
    expect(nis(D("42.5"))).toBe("₪42.50");
  });

  it("يجمع الكسور العشرية بدقة دون خطأ floating point", () => {
    expect(D("0.1").plus("0.2").toString()).toBe("0.3");
  });

  it("يحافظ على الدقة عند إنشاء المبالغ الكبيرة من نص", () => {
    expect(D("9007199254740993.01").plus("0.02").toString()).toBe(
      "9007199254740993.03",
    );
  });

  it("يقرب نصف الهللة بعيداً عن الصفر للجانب السالب أيضاً", () => {
    expect(money("-10.005").toFixed(2)).toBe("-10.01");
    expect(money("10.004").toFixed(2)).toBe("10.00");
  });

  it("لا يغير قيمة Decimal الأصلية عند إجراء عملية حسابية", () => {
    const original = D("100.00");
    const updated = original.plus("50.25");
    expect(original.toString()).toBe("100");
    expect(updated.toString()).toBe("150.25");
  });

  it("يقارن القيم العشرية لا هوية الكائنات", () => {
    expect(D("100.00").eq(D("100"))).toBe(true);
    expect(D("99.99").lt(D("100"))).toBe(true);
  });

  it("ينسق المبالغ الصغيرة والصفر بمنزلتين", () => {
    expect(nis("0")).toBe("₪0.00");
    expect(nis("0.1")).toBe("₪0.10");
  });
});
