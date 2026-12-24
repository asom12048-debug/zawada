import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/authorize";
import { nis } from "@/lib/money";
import { formatDate, orderStatusLabel, statusTone } from "@/lib/presentation";
import { ReorderButton } from "@/components/reorder-button";
import { ORDER_TRACKING_RANK } from "@/lib/order-tracking";

const steps=[
  {key:"PENDING_PROCUREMENT",title:"تم استلام الطلب",description:"الطلب مسجل ويجري تجهيز الأصناف المطلوبة."},
  {key:"LOADED_ON_VEHICLE",title:"خرج للتسليم",description:"تم تحميل الطلب على مركبة السائق وهو في مرحلة التسليم."},
  {key:"DELIVERED_PAID",title:"تم التسليم",description:"اكتمل التسليم وسُجّل التحصيل أو القيد الآجل."},
];


export default async function OrderDetails({params}:{params:Promise<{id:string}>}){
  const session=await requireRole(["RETAILER"]); const {id}=await params;
  const order=await prisma.order.findFirst({where:{id,retailer:{ownerId:session.user.id}},include:{retailer:true,items:{include:{product:true}},shift:{include:{driver:true}},cashbackEntries:true}});
  if(!order)notFound();
  const currentRank=ORDER_TRACKING_RANK[order.status]??0;
  const cancelled=order.status==="CANCELLED";
  const postponed=order.status==="POSTPONED_CLOSED";
  const terminal=cancelled||postponed;
  return <div className="order-detail-page">
    <div className="detail-breadcrumb"><Link href="/retailer/orders">طلباتي</Link><span>/</span><span>طلب {order.id.slice(-8).toUpperCase()}</span></div>
    <section className="order-detail-hero">
      <div><span className={`badge ${statusTone(order.status)}`}>{orderStatusLabel(order.status)}</span><h2>تفاصيل الطلب</h2><p>رقم الطلب: <b>{order.id.toUpperCase()}</b></p><small>أُنشئ {formatDate(order.createdAt)} · آخر تحديث {formatDate(order.updatedAt)}</small></div>
      <div className="detail-total"><span>المبلغ المطلوب عند التسليم</span><strong>{nis(order.finalPayableCod)}</strong><small>{order.items.length} أصناف</small></div>
    </section>

    <div className="order-detail-grid">
      <section className="card tracking-card" aria-labelledby="tracking-title"><div className="section-header"><div><p className="eyebrow">تتبع مباشر من حالة النظام</p><h3 id="tracking-title">رحلة الطلب</h3></div></div>
        {terminal&&<div className={cancelled?"inline-alert danger":"inline-alert"} role="status"><strong>{cancelled?"الطلب ملغى":"الطلب مؤجل أو مغلق"}</strong><span>{order.notes||"لا توجد ملاحظة إضافية مسجلة لهذا الطلب."}</span></div>}
        <ol className="tracking-timeline">{steps.map((step,index)=>{const completed=!terminal&&index<=currentRank;const active=!terminal&&index===currentRank;return <li key={step.key} className={completed?"completed":""}><span className="timeline-marker" aria-hidden="true">{completed?"✓":index+1}</span><div><div className="timeline-title"><strong>{step.title}</strong>{active&&<span className="badge badge-info">الحالة الحالية</span>}</div><p>{step.description}</p>{index===0&&<small>{formatDate(order.createdAt)}</small>}{index===2&&order.deliveredAt&&<small>{formatDate(order.deliveredAt)}</small>}</div></li>})}</ol>
        {order.shift?.driver&&<div className="delivery-agent"><span>مسؤول التسليم</span><strong>{order.shift.driver.name}</strong>{order.shift.driver.phone&&<span>{order.shift.driver.phone}</span>}</div>}
      </section>

      <aside className="card order-summary-card"><p className="eyebrow">ملخص مالي موثق</p><h3>حساب الطلب</h3><dl><div><dt>قيمة الأصناف قبل الخصم</dt><dd>{nis(order.subtotalAmount)}</dd></div><div className="positive"><dt>إجمالي التوفير</dt><dd>− {nis(order.totalDiscountSaved)}</dd></div><div><dt>رصيد كاش باك مستخدم</dt><dd>− {nis(order.redeemedCashback)}</dd></div><div className="total"><dt>الدفع عند التسليم</dt><dd>{nis(order.finalPayableCod)}</dd></div><div className="reward"><dt>كاش باك مكتسب</dt><dd>+ {nis(order.totalCashbackEarned)}</dd></div></dl><div className="address-box"><span>عنوان التسليم</span><strong>{order.retailer.shopName}</strong><p>{order.retailer.city}، {order.retailer.zone}{order.retailer.address?`، ${order.retailer.address}`:""}</p></div></aside>
    </div>

    <section className="card items-detail"><div className="section-header"><div><p className="eyebrow">الأصناف</p><h3>محتويات الطلب</h3></div><span className="badge">{order.items.length} أصناف</span></div><div className="order-items-table" role="table" aria-label="أصناف الطلب"><div className="order-item-head" role="row"><span>المنتج</span><span>الكمية</span><span>سعر الوحدة</span><span>الإجمالي</span></div>{order.items.map(item=><div className="order-item-row" role="row" key={item.id}><div><strong>{item.product.name}</strong><small>{item.product.unitSize} · {item.product.sku}</small></div><span data-label="الكمية">{item.quantity}</span><span data-label="سعر الوحدة">{nis(item.unitNetPrice)}</span><strong data-label="الإجمالي">{nis(Number(item.unitNetPrice)*item.quantity)}</strong></div>)}</div></section>
    {order.notes&&<section className="card order-note"><strong>ملاحظة الطلب</strong><p>{order.notes}</p></section>}
    <div className="detail-actions"><Link className="btn btn-secondary" href="/retailer/orders">العودة إلى الطلبات</Link><Link className="btn btn-secondary" href="/retailer">بدء طلب جديد</Link>{!terminal&&<ReorderButton scope={session.user.id} items={order.items.map((item) => ({ productId: item.productId, quantity: item.quantity }))} />}</div>
  </div>
}
