import Link from "next/link";
import { accountantStoreScope } from "@/lib/accountant-store-access";
import { prisma } from "@/lib/prisma";
import { statementNote } from "@/lib/accounting-statement";
import "@/components/admin-shop-operations.css";

export default async function StatementsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
 const scope = await accountantStoreScope();
 const params = await searchParams;
 const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
 const shops = q ? await prisma.retailerStore.findMany({ where: { shopName: { contains: q.replace(/[\\%_]/g, "\\where: { shopName: { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } }"), mode: "insensitive" }, ...(!scope.isAdmin ? { id: { in: scope.retailerStoreIds } } : {}) }, select: { id: true, shopName: true, city: true, zone: true }, orderBy: [{ shopName: "asc" }, { id: "asc" }], take: 26 }) : [];
 return <section className="shop-ops" dir="rtl">
  <header className="section-header"><div><h1>تصدير كشف حساب محل</h1><p>كشف الذمم بالشيكل: رصيد افتتاحي، حركات مرتبة بالتاريخ، ورصيد ختامي.</p></div><Link className="btn btn-secondary" href="/accounting/control">أرصدة المحلات</Link></header>
  <form className="card shop-ops-filters" method="get" key={q}><label>ابحث باسم المحل<input type="search" name="q" defaultValue={q} required maxLength={100}/></label><button type="submit" className="btn btn-primary">بحث</button></form>
  {q && shops.length === 0 && <p className="card">ما في محلات مطابقة.</p>}
  {shops.length > 25 && <p className="card">ضيّق البحث لعرض ٢٥ نتيجة أو أقل.</p>}
  {shops.length > 0 && shops.length <= 25 && <form className="card shop-ops-fields" method="get" action="/api/accountant/statement-export" key={`export:${q}`}>
   <label>المحل<select name="store" defaultValue={shops.length === 1 ? shops[0].id : ""} required><option value="" disabled>اختَر المحل</option>{shops.map(shop => <option key={shop.id} value={shop.id}>{[shop.shopName, shop.city, shop.zone, shop.id].filter(Boolean).join(" · ")}</option>)}</select></label>
   <label>من تاريخ (UTC)<input name="from" type="date" required/></label><label>إلى تاريخ شامل (UTC)<input name="to" type="date" required/></label>
   <p>{statementNote} الدفعات تظهر بتاريخ تسجيلها.</p><div><button type="submit" className="btn btn-primary">تنزيل كشف الحساب (CSV)</button></div>
  </form>}
 </section>;
}
