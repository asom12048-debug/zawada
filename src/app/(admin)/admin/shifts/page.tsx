import { AssignShiftButton } from "@/components/assign-shift-button";
import { nis } from "@/lib/money";
import { formatDate, shiftStatusLabel, statusTone } from "@/lib/presentation";
import { prisma } from "@/lib/prisma";

export default async function ShiftsPage() {
  const shifts = await prisma.driverShift.findMany({ include: { driver: true, alerts: { where: { isResolved: false } }, _count: { select: { orders: true, transactions: true } } }, orderBy: { openedAt: "desc" } });
  const stops = await prisma.deliveryStop.findMany({ where: { status: "LOADED", run: { status: "LOADED" }, order: { status: "PENDING_PROCUREMENT", shiftId: null } }, select: { orderId: true, run: { select: { driverId: true, driver: { select: { name: true } } } } } });
  const waiting = new Map<string, { name: string; orderIds: string[] }>();
  for (const stop of stops) {
    const entry = waiting.get(stop.run.driverId) ?? { name: stop.run.driver.name, orderIds: [] };
    entry.orderIds.push(stop.orderId);
    waiting.set(stop.run.driverId, entry);
  }
  return <div className="admin-list-page"><div className="section-header"><div><p className="eyebrow">الرقابة والتسوية</p><h2>حيازة السائقين</h2><p>راجع النقد المتوقع والتنبيهات وحالة كل وردية قبل التسوية.</p></div><span className="badge badge-info">{shifts.length} وردية</span></div>{waiting.size > 0 && <section className="card" aria-label="طلبات محمّلة بانتظار السائق"><h3>طلبات محمّلة لسا ما وصلت للسائق</h3>{[...waiting].map(([driverId, group]) => <div key={driverId}><p>{group.name} · {group.orderIds.length} طلب</p><AssignShiftButton driverId={driverId} driverName={group.name} orderIds={group.orderIds} /></div>)}</section>}{shifts.length === 0 ? <div className="empty-state">لا توجد ورديات مسجلة.</div> : <div className="shift-admin-list">{shifts.map((shift) => { const warning = Number(shift.currentCashInHand) > 15000 || shift.alerts.length > 0; return <article className={`shift-admin-card ${warning ? "needs-attention" : ""}`} key={shift.id}><div><div className="shift-driver-heading"><h3>{shift.driver.name}</h3><span className={`badge ${statusTone(shift.status)}`}>{shiftStatusLabel(shift.status)}</span></div><p>بدأت {formatDate(shift.openedAt)}</p><small>{shift._count.orders} طلب · {shift._count.transactions} حركة مالية</small></div><dl><div><dt>المحصّل</dt><dd>{nis(shift.totalCollectedCash)}</dd></div><div><dt>الإيداعات</dt><dd>{nis(shift.totalAtmDeposits)}</dd></div><div><dt>النقد في اليد</dt><dd className={warning ? "danger-value" : "success-value"}>{nis(shift.currentCashInHand)}</dd></div><div><dt>تنبيهات مفتوحة</dt><dd>{shift.alerts.length}</dd></div></dl></article>; })}</div>}</div>;
}
