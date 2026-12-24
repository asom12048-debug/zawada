import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/authorize";
import { nis } from "@/lib/money";
import { formatDate, orderStatusLabel } from "@/lib/presentation";
import { EmptyState, OrderStatusBadge, PageHeader } from "@/components/ui/workspace-elements";
import { Card, ActionLink } from "@/components/ui/actions";
import { parseRetailerOrdersPage, RETAILER_ORDERS_PAGE_SIZE } from "@/lib/retailer-order-pagination";

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
 const s = await requireRole(["RETAILER"]);
 const params = await searchParams;
 const where = { retailer: { ownerId: s.user.id } };
 const total = await prisma.order.count({ where });
 const totalPages = Math.max(1, Math.ceil(total / RETAILER_ORDERS_PAGE_SIZE));
 const page = Math.min(parseRetailerOrdersPage(params.page), totalPages);
 const rows = await prisma.order.findMany({
  where,
  select: { id: true, createdAt: true, status: true, finalPayableCod: true, _count: { select: { items: true } } },
  orderBy: { createdAt: "desc" },
  skip: (page - 1) * RETAILER_ORDERS_PAGE_SIZE,
  take: RETAILER_ORDERS_PAGE_SIZE,
 });
 const first = total === 0 ? 0 : (page - 1) * RETAILER_ORDERS_PAGE_SIZE + 1;
 const last = Math.min(page * RETAILER_ORDERS_PAGE_SIZE, total);
 const pageHref = (target: number) => `/retailer/orders?page=${target}`;

 return <div className="retailer-orders-page">
  <PageHeader eyebrow="سجل الطلبات" title="طلباتي" description="تابع حالة التجهيز والتسليم والقيمة النهائية لكل طلب." />
  {rows.length ? <>
   <p className="retailer-orders-count" aria-live="polite">عرض {first}–{last} من {total} طلب</p>
   <div className="orders-list">{rows.map(o => <Card className="order-card" key={o.id}>
    <div className="order-card-top"><div><OrderStatusBadge status={o.status}/><h3>طلب رقم {o.id.slice(-8).toUpperCase()}</h3><small>{formatDate(o.createdAt)}</small></div><strong>{nis(o.finalPayableCod)}</strong></div>
    <div className="order-meta"><span>{o._count.items} أصناف</span><span>{o.status === "DELIVERED_CREDIT" ? "آجل سابق" : "الدفع عند التسليم"}</span></div>
    <div className="order-progress" aria-label={`حالة الطلب: ${orderStatusLabel(o.status)}`}><i className="done"/><i className={["LOADED_ON_VEHICLE", "DELIVERED_PAID", "DELIVERED_CREDIT"].includes(o.status) ? "done" : ""}/><i className={["DELIVERED_PAID", "DELIVERED_CREDIT"].includes(o.status) ? "done" : ""}/></div>
    <div className="zw-card-actions"><ActionLink href={`/retailer/orders/${o.id}`}>عرض التفاصيل وتتبع الطلب</ActionLink><ActionLink variant="secondary" href={`/retailer/orders/${o.id}/invoice`}>بيان الطلب للطباعة</ActionLink></div>
   </Card>)}</div>
   {totalPages > 1 && <nav className="orders-pagination" aria-label="صفحات الطلبات">
    {page > 1 ? <Link className="btn btn-secondary" href={pageHref(page - 1)}>الطلبات الأحدث</Link> : <span aria-hidden="true"/>}
    <span>صفحة {page} من {totalPages}</span>
    {page < totalPages ? <Link className="btn btn-secondary" href={pageHref(page + 1)}>الطلبات الأقدم</Link> : <span aria-hidden="true"/>}
   </nav>}
  </> : <EmptyState title="لا توجد طلبات بعد" description="بعد إرسال أول طلب سيظهر هنا مع حالته وقيمته وتاريخ إنشائه." actions={<ActionLink href="/retailer/catalog">تصفح الكتالوج</ActionLink>}/>}
 </div>;
}
