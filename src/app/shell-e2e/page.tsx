import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";

const links = [
  { href: "/shell-e2e", label: "لوحة التشغيل الرئيسية" },
  { href: "/shell-e2e/catalog", label: "كتالوج المنتجات والعروض اليومية" },
  { href: "/shell-e2e/orders", label: "الطلبات وحالات التسليم" },
  { href: "/shell-e2e/reports", label: "التقارير والتحليلات التشغيلية" },
];

export default function ShellE2EPage() {
  if (process.env.NODE_ENV === "production" || process.env.PLAYWRIGHT_E2E !== "1") notFound();
  return <Shell title="اختبار الواجهة الاحترافية" links={links}>
    <section className="card"><h2>محتوى اختبار متجاوب</h2><p>تتحقق هذه الصفحة من سلوك الغلاف والتنقل على أحجام الهاتف.</p></section>
    <div className="table-scroll" data-testid="wide-table-region" tabIndex={0} aria-label="جدول اختبار قابل للتمرير أفقيًا">
      <table style={{ minWidth: 760 }}>
        <thead><tr><th>المنتج</th><th>الفئة</th><th>المخزون</th><th>السعر</th><th>الخصم</th><th>حالة التوريد</th></tr></thead>
        <tbody><tr><td>منتج اختبار طويل</td><td>مواد استهلاكية</td><td>120</td><td>18.00</td><td>10%</td><td>متاح للتوريد</td></tr></tbody>
      </table>
    </div>
  </Shell>;
}
