import Link from "next/link";
import { notFound } from "next/navigation";
import { CatalogImage } from "@/components/catalog-product-media";
import { demandFilters, loadAdminShopProfile } from "@/lib/admin-shop-demand";
import type { ShopDashboardParams } from "@/lib/field-shop-dashboard";
import { googleMapsDirectionsUrl } from "@/lib/google-maps-url";
import { nis } from "@/lib/money";
import { formatDate, orderStatusLabel } from "@/lib/presentation";
import "@/components/admin-shop-operations.css";

export default async function AdminShopProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ShopDashboardParams> }) {
 const { id } = await params;
 const { page } = demandFilters(await searchParams);
 const data = await loadAdminShopProfile(id, page);
 if (!data) notFound();
 const { shop, orders, total, totalSales, hasNext } = data;
 const path = `/admin/field-shops/${encodeURIComponent(id)}`;
 const { latitude, longitude } = shop;
 const directionsHref = latitude !== null && longitude !== null ? googleMapsDirectionsUrl(latitude, longitude) : null;
 return <section className="shop-ops" dir="rtl">
  <header className="section-header"><div><p className="eyebrow">ملف المحل</p><h1>{shop.name}</h1></div><Link className="btn btn-secondary" href="/admin/field-shops">رجوع للمحلات</Link></header>
  <section className="card" aria-labelledby="shop-sales-title"><h2 id="shop-sales-title">إجمالي المبيعات</h2><p><strong><bdi>{nis(totalSales)}</bdi></strong></p><p>مجموع المبالغ النهائية للطلبات المسلّمة، المدفوعة وعلى الحساب، من كامل سجل المحل. لا يمثّل النقد المحصّل.</p></section>
  <section className="card"><h2>بيانات المحل</h2><dl className="shop-ops-meta">
   <div><dt>اسم التاجر</dt><dd>{shop.merchant}</dd></div><div><dt>الجوال</dt><dd><bdi>{shop.phone ?? "غير مسجّل"}</bdi></dd></div><div><dt>المندوب</dt><dd>{shop.agent}</dd></div>
   <div><dt>حالة حساب التاجر</dt><dd>{shop.activatedAt ? "مفعّل" : "بانتظار التفعيل"}</dd></div><div><dt>حالة المحل</dt><dd>{shop.isActive ? "نشط" : "موقوف"}</dd></div><div><dt>تاريخ التسجيل</dt><dd>{formatDate(shop.createdAt)}</dd></div>
   <div><dt>العنوان</dt><dd>{[shop.city, shop.zone, shop.address].filter(Boolean).join("، ")}</dd></div>
  </dl>
  <div className="shop-ops-actions">
   <CatalogImage src={`/api/field-shop-photo/${encodeURIComponent(id)}`} alt={`واجهة ${shop.name}`} width={260} height={150} />
   {directionsHref && <a className="btn btn-secondary" href={directionsHref} target="_blank" rel="noopener noreferrer">افتح موقع المحل</a>}
  </div></section>
  <section className="card shop-ops-table"><h2>طلبات المحل ({new Intl.NumberFormat("ar-PS-u-nu-latn").format(total)})</h2>
   {!orders.length ? <p>ما في طلبات بهالصفحة.</p> : <table><thead><tr><th scope="col">الطلب</th><th scope="col">التاريخ</th><th scope="col">الحالة</th><th scope="col">المبلغ النهائي</th></tr></thead><tbody>{orders.map(order => <tr key={order.id}><th scope="row"><Link href={`${path}/orders/${encodeURIComponent(order.id)}`}><bdi>{order.id}</bdi></Link></th><td>{formatDate(order.createdAt)}</td><td>{orderStatusLabel(order.status)}</td><td>{nis(order.finalPayableCod)}</td></tr>)}</tbody></table>}
  </section><nav className="shop-ops-actions" aria-label="صفحات طلبات المحل">{page > 1 && <Link href={`${path}?page=${page - 1}`}>السابق</Link>}<span>صفحة {page}</span>{hasNext && <Link href={`${path}?page=${page + 1}`}>التالي</Link>}</nav>
 </section>;
}
