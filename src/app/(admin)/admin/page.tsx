import { AutoRefresh } from "@/components/auto-refresh";
import Link from "next/link";
import { nis } from "@/lib/money";
import { prisma } from "@/lib/prisma";

export default async function AdminDashboard() {
  const [orders, openShifts, alerts, products, pendingOrders] = await Promise.all([
    prisma.order.aggregate({ where: { status: { not: "POSTPONED_CLOSED" } }, _sum: { finalPayableCod: true }, _count: true }),
    prisma.driverShift.aggregate({ where: { status: "OPEN" }, _count: true, _sum: { currentCashInHand: true, totalCollectedCash: true } }),
    prisma.cashAlert.count({ where: { isResolved: false } }),
    prisma.product.count({ where: { isActive: true } }),
    prisma.order.count({ where: { status: "PENDING_PROCUREMENT" } }),
  ]);

  const metrics = [
    { label: "قيمة الطلبات", value: nis(orders._sum.finalPayableCod ?? 0), note: `عبر ${orders._count} طلب مسجل`, tone: "brand" },
    { label: "النقد لدى السائقين", value: nis(openShifts._sum.currentCashInHand ?? 0), note: `${openShifts._count} وردية مفتوحة`, tone: Number(openShifts._sum.currentCashInHand ?? 0) > 15000 ? "danger" : "success" },
    { label: "المحصّل في الورديات", value: nis(openShifts._sum.totalCollectedCash ?? 0), note: "إجمالي التحصيل الموثق", tone: "info" },
    { label: "التنبيهات المفتوحة", value: String(alerts), note: alerts ? "تحتاج مراجعة تشغيلية" : "لا توجد تنبيهات معلقة", tone: alerts ? "warning" : "success" },
  ];

  return (
    <div className="admin-dashboard">
      <section className="admin-hero">
        <div><p className="eyebrow">مركز القيادة</p><h2>صورة تشغيلية موحدة لاتخاذ القرار</h2><p>راقب الطلبات والورديات والنقد والتنبيهات من مصدر البيانات التشغيلي نفسه، ثم انتقل مباشرة إلى مساحة المعالجة.</p></div>
        <div className="admin-hero-actions"><Link className="btn btn-primary" href="/admin/shifts">مراجعة الحيازة</Link><Link className="btn btn-secondary" href="/admin/procurement">متابعة المشتريات</Link><AutoRefresh label="تحديث البيانات" /></div>
      </section>

      <section className="admin-metrics" aria-label="مؤشرات التشغيل">
        {metrics.map((metric) => <article className={`admin-metric ${metric.tone}`} key={metric.label}><span>{metric.label}</span><strong>{metric.value}</strong><small>{metric.note}</small></article>)}
      </section>

      <section className="admin-priority-grid">
        <article className="admin-priority-card"><div><p className="eyebrow">تدفق الطلب</p><h3>طلبات بانتظار التجهيز</h3><strong>{pendingOrders}</strong><p>طلبات ما زالت في حالة المشتريات أو التجهيز الأولي.</p></div><Link href="/admin/procurement">فتح قائمة المشتريات ←</Link></article>
        <article className="admin-priority-card"><div><p className="eyebrow">الكتالوج</p><h3>منتجات نشطة</h3><strong>{products}</strong><p>منتجات متاحة حاليًا ضمن الكتالوج التشغيلي.</p></div><Link href="/admin/products">مراجعة التسعير ←</Link></article>
        <article className={`admin-priority-card ${alerts ? "needs-attention" : ""}`}><div><p className="eyebrow">الرقابة</p><h3>تنبيهات الحيازة</h3><strong>{alerts}</strong><p>{alerts ? "توجد تنبيهات مفتوحة تتطلب المراجعة." : "جميع تنبيهات الحيازة مغلقة حاليًا."}</p></div><Link href="/admin/shifts">مراجعة الورديات ←</Link></article>
      </section>
    </div>
  );
}
