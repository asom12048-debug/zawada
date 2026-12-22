import { notFound } from "next/navigation";
import { HasadWorkspace } from "@/components/hasad-workspace";
import { deliveryDirections } from "@/lib/delivery-directions";
import "@/app/hasad-reference.css";
import "@/app/admin-workspace.css";
import "@/app/(driver)/driver-workspace.css";
import "@/app/accounting-workspace.css";
import "@/components/admin-shop-operations.css";

const sections = {
 admin: [{ href: "/admin", label: "لوحة المؤشرات", icon: "home" }, { href: "/admin/field-shops", label: "محلات المندوبين", icon: "box" }],
 accounting: [
  { href: "/accounting/overview", label: "المتابعة اليومية", icon: "home" },
  { href: "/accounting/receivables", label: "ذمم الطلبات وتسجيل الدفعات", icon: "receipt" },
  { href: "/accounting/shifts", label: "تسوية الورديات", icon: "receipt" },
  { href: "/accounting/audit", label: "سجل التدقيق المالي", icon: "shield" },
 ],
 field: [{ href: "/driver", label: "الوردية والتسليم", icon: "truck" }, { href: "/driver/locations", label: "مواقع المحلات", icon: "box" }],
} satisfies Record<string, React.ComponentProps<typeof HasadWorkspace>["links"]>;
export default async function OperationsFixture({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
 if (process.env.NODE_ENV === "production" || process.env.PLAYWRIGHT_E2E !== "1") notFound();
 const kind = (await searchParams).kind;
 if (kind !== "admin" && kind !== "accounting" && kind !== "field") notFound();
 const gps = deliveryDirections({ latitude: 31.9, longitude: 35.2 });
 const isField = kind === "field";
 const isAccounting = kind === "accounting";
 return <HasadWorkspace title={isField ? "مساحة المندوب" : isAccounting ? "الحسابات والتسويات" : "واجهة التشغيل"} brand={isField ? "زوّادة | العمل الميداني" : isAccounting ? "زوّادة | الحسابات" : "زوّادة | مساحة العمل"} links={sections[kind]}>
  <section className="shop-ops"><h1>واجهة اختبار الجوال</h1>{isAccounting && <section className="card">
    <p className="eyebrow">مؤشرات توضيحية للاختبار فقط</p><h2>ملخص العمل المالي</h2>
    <dl className="shop-ops-meta"><div><dt>ذمم تحتاج مراجعة</dt><dd>١٢ طلبًا</dd></div><div><dt>مبالغ للمطابقة</dt><dd><bdi>٤٬٨٥٠ ₪</bdi></dd></div><div><dt>ورديات مفتوحة</dt><dd>٣ ورديات</dd></div></dl>
   </section>}<div className="card shop-ops-filters"><label>من تاريخ<input type="date"/></label></div>
   <div className="card shop-ops-table" data-testid="operations-wide-table" tabIndex={0}><table style={{ minWidth: 720 }}><thead><tr><th>مرجع الحركة</th><th>المبلغ</th></tr></thead><tbody><tr><td>اختبار</td><td>12.00</td></tr></tbody></table></div>
   {kind === "field" && gps && <a className="btn btn-secondary driver-directions" href={gps.href} target="_blank" rel="noopener noreferrer">افتح اتجاهات التوصيل</a>}
  </section>
 </HasadWorkspace>;
}
