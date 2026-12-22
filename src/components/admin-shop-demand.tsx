import Link from "next/link";
import { loadProductDemand, loadShopDemand } from "@/lib/admin-shop-demand";
import type { ShopDashboardParams } from "@/lib/field-shop-dashboard";
import { nis } from "@/lib/money";
import "./admin-shop-operations.css";

const count = new Intl.NumberFormat("ar-PS-u-nu-latn");
export async function AdminShopDemand({ kind, params }: { kind: "shop" | "product"; params: ShopDashboardParams }) {
 const products = kind === "product";
 const path = products ? "/admin/product-demand" : "/admin/field-shops/demand";
 const data = products ? await loadProductDemand(params) : await loadShopDemand(params);
 const { filters, rows, hasNext } = data;
 const applied = { q: filters.q, sort: filters.least ? "least" : "most", ...(products ? { category: filters.category } : { agent: filters.agent }) };
 const link = (page: number) => `${path}?${new URLSearchParams({ ...applied, page: String(page) })}`;
 const exportHref = `/api/admin/demand-export?${new URLSearchParams({ ...applied, kind })}`;
 return <section className="shop-ops" dir="rtl">
  <header className="section-header"><div><p className="eyebrow">متابعة الطلبات</p><h1>{products ? "الطلب على المنتجات" : "ترتيب المحلات حسب الطلب"}</h1></div><Link className="btn btn-secondary" href="/admin/field-shops">رجوع لمتابعة المحلات</Link></header>
  <p>{products ? "ترتيب الأصناف النشطة حسب مجموع الوحدات المطلوبة، مع عرض عدد الطلبات لكل صنف." : "ترتيب المحلات التي سجّلها المندوبون حسب عدد طلبات كل محل."} يشمل السجل الكامل، بما فيه النتائج بدون طلبات. الطلبات المؤجلة والمغلقة غير محسوبة.</p>
  {!products && <p>إجمالي المبيعات هو مجموع المبالغ النهائية للطلبات المسلّمة، المدفوعة وعلى الحساب، وليس النقد المحصّل.</p>}
  <form className="card shop-ops-filters" method="get" action={path} key={`${filters.category}:${filters.agent}:${filters.q}:${filters.least}`}>
   <label>بحث<input type="search" name="q" maxLength={120} defaultValue={filters.q} placeholder={products ? "اسم الصنف أو رمزه" : "اسم المحل"} /></label>
   {"categories" in data ? <label>الفئة<select name="category" defaultValue={filters.category}><option value="">كل الفئات</option>{filters.category && !data.categories.some(row => row.category === filters.category) && <option>{filters.category}</option>}{data.categories.map(row => <option key={row.category}>{row.category}</option>)}</select></label> : <label>المندوب<select name="agent" defaultValue={filters.agent}><option value="">كل المندوبين</option>{filters.agent && !data.agents.some(row => row.id === filters.agent) && <option value={filters.agent}>مندوب غير موجود</option>}{data.agents.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
   <label>الترتيب<select name="sort" defaultValue={filters.least ? "least" : "most"}><option value="most">الأكثر طلبًا</option><option value="least">الأقل طلبًا</option></select></label>
   <button className="btn btn-primary" type="submit">عرض النتائج</button><Link className="btn btn-secondary" href={path}>مسح الفلاتر</Link>
  </form>
  <div className="shop-ops-actions"><a className="btn btn-secondary" href={exportHref}>تصدير التقرير (CSV)</a><span>يشمل كل الصفحات حسب الفلاتر والترتيب المطبّقين.</span></div>
  {!rows.length ? <p className="card">لا توجد نتائج مطابقة.</p> : <div className="card shop-ops-table"><table>
   <caption>{products ? "الأصناف حسب الطلب" : "المحلات حسب الطلب"}</caption><thead><tr><th scope="col">{products ? "الصنف" : "المحل"}</th><th scope="col">{products ? "الفئة" : "المندوب"}</th>{products && <th scope="col">الوحدات المطلوبة</th>}<th scope="col">عدد الطلبات</th>{!products && <th scope="col">إجمالي المبيعات</th>}</tr></thead>
   <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{"sku" in row ? <>{row.name}<small><bdi>{row.sku}</bdi> · {row.unitSize}</small></> : <Link href={`/admin/field-shops/${encodeURIComponent(row.id)}`}>{row.name}</Link>}</th><td>{row.category}</td>{"units" in row && <td>{count.format(row.units)}</td>}<td>{count.format(row.orders)}</td>{"totalSales" in row && <td><bdi>{nis(row.totalSales)}</bdi></td>}</tr>)}</tbody>
  </table></div>}
  <nav className="shop-ops-actions" aria-label="صفحات النتائج">{filters.page > 1 && <Link className="btn btn-secondary" href={link(filters.page - 1)}>السابق</Link>}<span>صفحة {count.format(filters.page)}</span>{hasNext && <Link className="btn btn-secondary" href={link(filters.page + 1)}>التالي</Link>}</nav>
 </section>;
}
