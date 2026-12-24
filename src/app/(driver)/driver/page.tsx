import Link from "next/link";
import { Deliver } from "@/components/driver-actions";
import { DriverDeposit } from "@/components/driver-deposit";
import { DriverStopTools } from "@/components/driver-stop-tools";
import { requireRole } from "@/lib/authorize";
import { loadDriverOrderGps } from "@/lib/driver-order-gps";
import { driverStopLinks } from "@/lib/driver-stop-links";
import { nis } from "@/lib/money";
import { orderStatusLabel, formatDate } from "@/lib/presentation";
import { prisma } from "@/lib/prisma";
import { workspaceSearchMatches } from "@/lib/workspace-navigation";
import "./ready-orders.css";

export default async function DriverPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
 const session = await requireRole(["DRIVER"]);
 const shift = await prisma.driverShift.findFirst({ where: { driverId: session.user.id, status: "OPEN" }, include: { orders: { include: { retailer: { select: { shopName: true, city: true, zone: true, address: true } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }, transactions: { where: { type: "ATM_DEPOSIT" }, orderBy: { createdAt: "desc" }, take: 3 }, alerts: { where: { isResolved: false }, orderBy: { createdAt: "desc" }, take: 1, select: { id: true, amount: true, threshold: true, createdAt: true } } }, orderBy: { openedAt: "desc" } });
 if (!shift) return <section className="driver-empty"><h1>لا توجد وردية مفتوحة</h1><p>لا توجد عهدة مرتبطة بحسابك الآن.</p><Link className="btn btn-secondary" href="/driver/locations">مواقع المحلات للطلبات المعيّنة</Link></section>;
 const cashInHand = Number(shift.currentCashInHand);
 const activeCashAlert = shift.alerts[0] ?? null;
 const cashThreshold = Number(activeCashAlert?.threshold ?? 15000);
 const cashWarning = cashInHand > cashThreshold || Boolean(activeCashAlert);
 const assigned = new Map((shift.orders.some(order => order.status === "LOADED_ON_VEHICLE") ? await loadDriverOrderGps(shift.id) : []).map(row => [row.orderId, row]));
 const ready = shift.orders.filter(order => order.status === "LOADED_ON_VEHICLE" && assigned.has(order.id));
 const other = shift.orders.filter(order => order.status !== "LOADED_ON_VEHICLE");
 const completed = other.filter(order => order.status === "DELIVERED_PAID" || order.status === "DELIVERED_CREDIT").length;
 const raw = (await searchParams).q;
 const q = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
 const visible = ready.filter(({ id, retailer }) => !q || workspaceSearchMatches([id, retailer.shopName, retailer.city, retailer.zone, retailer.address].join(" "), q));

 return <div className="driver-dashboard">
  <section className="driver-shift-hero"><div><p className="eyebrow">وردية نشطة</p><h1>مسار التسليم اليومي</h1><p>بداية الوردية: {formatDate(shift.openedAt)}</p></div><div className="driver-shift-counts" aria-label="ملخص الطلبات"><div><span>جاهزة للتسليم</span><strong>{ready.length}</strong></div><div><span>مكتملة</span><strong>{completed}</strong></div><div><span>الإجمالي المعروض</span><strong>{ready.length + other.length}</strong></div></div></section>
  {cashWarning && <div className="driver-alert" role="alert"><strong>تنبيه حيازة نقدية</strong><span>{cashInHand > cashThreshold ? `الرصيد النقدي في اليد (${nis(cashInHand)}) تجاوز الحد التشغيلي (${nis(cashThreshold)}). سجّل الإيداع المعتمد قبل متابعة تحصيلات إضافية.` : `تم خفض الرصيد النقدي، لكن ما زال هناك تنبيه مفتوح بانتظار مراجعة المحاسب أو الإدارة.`}</span><a href="#driver-deposits">انتقل إلى الإيداعات</a></div>}
  <section aria-labelledby="driver-orders"><div className="section-header"><div><p className="eyebrow">قائمة التنفيذ</p><h2 id="driver-orders">الطلبات الجاهزة للتسليم</h2><p>اتصل بالعميل أو راجع الموقع قبل الانطلاق، وأكّد التحصيل بعد التسليم.</p></div><span className="badge badge-info">{visible.length} من {ready.length}</span></div>
   {ready.length > 0 && <form key={q} className="driver-queue-search" action="/driver" method="get"><label>بحث في الطلبات الجاهزة<input name="q" type="search" maxLength={100} defaultValue={q} placeholder="المحل، المنطقة أو رقم الطلب"/></label><button type="submit" className="btn btn-primary">بحث</button>{q && <Link className="btn btn-secondary" href="/driver">مسح البحث</Link>}</form>}
   {!visible.length ? <div className="empty-state">{ready.length ? "ما في طلبات جاهزة مطابقة للبحث." : "ما في طلبات جاهزة للتسليم في هذه الوردية."}</div> : <div className="driver-ready-list">{visible.map(order => {
    const point = assigned.get(order.id);
    if (!point) return null;
    const links = driverStopLinks(point, { latitude: point.registeredLatitude, longitude: point.registeredLongitude }, point.phone);
    const shop = order.retailer.shopName;
    return <article key={order.id} className="card driver-ready-card">
     <header className="driver-ready-heading"><div><h3>{shop}</h3><small>رقم الطلب: <bdi>{order.id}</bdi></small></div><span className="badge badge-info">جاهز للتسليم</span></header>
     <dl className="driver-ready-meta"><div><dt>عنوان المحل</dt><dd>{[order.retailer.city, order.retailer.zone, order.retailer.address].filter(Boolean).join("، ") || "غير مسجّل"}</dd></div><div><dt>المبلغ المطلوب</dt><dd><bdi>{nis(order.finalPayableCod)}</bdi></dd></div></dl>
     <DriverStopTools shop={shop} links={links}/>
     <div className="driver-confirm-panel"><Deliver orderId={order.id} amount={order.finalPayableCod.toString()}/></div>
    </article>;
   })}</div>}
  </section>
  {other.length > 0 && <details className="card driver-other-orders"><summary>باقي طلبات الوردية ({other.length})</summary><ul>{other.map(order => <li key={order.id}><strong>{order.retailer.shopName}</strong> · {orderStatusLabel(order.status)} · <bdi>{order.id}</bdi></li>)}</ul></details>}
  <section className="driver-money-grid" aria-label="ملخص العهدة النقدية"><article><span>قيمة الحمولة</span><strong>{nis(shift.totalLoadedValue)}</strong><small>إجمالي ما بدأ ضمن العهدة</small></article><article><span>المحصّل</span><strong>{nis(shift.totalCollectedCash)}</strong><small>تحصيلات موثقة في الوردية</small></article><article><span>الإيداعات</span><strong>{nis(shift.totalAtmDeposits)}</strong><small>مبالغ تم إيداعها وتسجيلها</small></article><article className={cashWarning ? "danger" : "success"}><span>النقد في اليد</span><strong>{nis(shift.currentCashInHand)}</strong><small>المبلغ المتوقع ضمن عهدتك الآن</small></article></section>
  <section className="driver-deposit-section" id="driver-deposits"><div className="section-header"><div><p className="eyebrow">إدارة النقد</p><h2>الإيداعات</h2><p>سجّل إيداع ATM مع رابط الإيصال ليُحدّث رصيد الوردية.</p></div><DriverDeposit shiftId={shift.id} cashInHand={cashInHand}/></div>{shift.transactions.length > 0 && <div className="driver-deposit-history">{shift.transactions.map(transaction => <article key={transaction.id}><div><strong>{nis(transaction.amount)}</strong><small>{formatDate(transaction.createdAt)}</small></div>{transaction.receiptImageUrl && <a href={transaction.receiptImageUrl} target="_blank" rel="noreferrer">عرض الإيصال</a>}</article>)}</div>}</section>
 </div>;
}
