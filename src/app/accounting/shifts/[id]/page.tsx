import Link from "next/link";
import { notFound } from "next/navigation";
import { HttpError } from "@/lib/authorize";
import { loadShiftMovements, movementLabel } from "@/lib/accounting-workspace";
import { ShiftSettlementForm } from "@/components/shift-settlement-form";
import { CashAlertReviewPanel } from "@/components/cash-alert-review-panel";
import { prisma } from "@/lib/prisma";
import { nis } from "@/lib/money";
import { formatDate, shiftStatusLabel } from "@/lib/presentation";
import "@/components/admin-shop-operations.css";

export default async function ShiftMovementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
 const { id } = await params;
 const report = await loadShiftMovements(id, (await searchParams).page).catch((error: unknown) => {
  if (error instanceof HttpError && (error.status === 404 || error.status === 400)) notFound();
  throw error;
 });
 const { shift, rows, page, hasNext } = report;
 const path = `/accounting/shifts/${encodeURIComponent(id)}`;
 const alerts = await prisma.cashAlert.findMany({ where: { shiftId: shift.id, isResolved: false }, orderBy: { createdAt: "desc" }, select: { id: true, amount: true, threshold: true, createdAt: true } });
 return <section className="shop-ops" dir="rtl">
  <header className="section-header"><div><h1>حركات الوردية</h1><p>{shift.driver.name} · {shiftStatusLabel(shift.status)} · {formatDate(shift.openedAt)}</p></div><Link className="btn btn-secondary" href={`/accounting/shifts${shift.status === "ZEROED_OUT" ? "?status=closed" : ""}`}>رجوع للورديات</Link></header>
  <section className="card"><h2>ملخص الوردية</h2><dl className="shop-ops-meta">
   <div><dt>المحصّل</dt><dd><bdi>{nis(shift.totalCollectedCash)}</bdi></dd></div><div><dt>الإيداعات</dt><dd><bdi>{nis(shift.totalAtmDeposits)}</bdi></dd></div>
   <div><dt>النقد المتوقع في اليد</dt><dd><bdi>{nis(shift.currentCashInHand)}</bdi></dd></div><div><dt>المسلّم للمحاسب</dt><dd><bdi>{nis(shift.cashHandedToAccountant)}</bdi></dd></div><div><dt>الفرق المسجّل</dt><dd><bdi>{nis(shift.varianceAmount)}</bdi></dd></div>
  </dl><a className="btn btn-secondary" href={`/api/accountant/shift-movements-export?${new URLSearchParams({ shift: id })}`}>تصدير حركات الوردية (CSV)</a></section>
  <CashAlertReviewPanel alerts={alerts.map(alert => ({ id: alert.id, amount: alert.amount.toString(), threshold: alert.threshold.toString(), createdAt: alert.createdAt.toISOString() }))} />
  {shift.status === "OPEN" ? (
   <section className="card">
    <h2>استلام النقد وتسوية الوردية</h2>
    <p>النقد المتوقع حاليًا: <bdi>{nis(shift.currentCashInHand)}</bdi>. أدخل المبلغ الذي استلمته فعليًا من السائق، ولا يمكن إغلاق الوردية قبل مطابقة الرصيد.</p>
    <ShiftSettlementForm shiftId={shift.id} />
   </section>
  ) : (
   <section className="card"><h2>حالة التسوية</h2><p>هذه الوردية مسوّاة ومغلقة. راجع سجل الحركات أعلاه لتتبع الاستلام والفرق المسجل.</p></section>
  )}
  <section className="card shop-ops-table"><h2>السجل النقدي</h2>{rows.length ? <table><thead><tr><th scope="col">وقت التسجيل</th><th scope="col">النوع</th><th scope="col">المبلغ المسجّل</th><th scope="col">مرجع الحركة</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td>{formatDate(row.createdAt)}</td><td>{movementLabel(row.type)}</td><td><bdi>{nis(row.amount)}</bdi></td><td><bdi>{row.id}</bdi></td></tr>)}</tbody></table> : <p>ما في حركات بهالصفحة.</p>}<p>هذا السجل للوردية فقط؛ دفعات الذمم موجودة في سجل مستقل.</p></section>
  <nav aria-label="صفحات الحركات" className="shop-ops-actions">{page > 1 && <Link href={`${path}?page=${page - 1}`}>السابق</Link>}<span>صفحة {page}</span>{hasNext && <Link href={`${path}?page=${page + 1}`}>التالي</Link>}</nav>
 </section>;
}
