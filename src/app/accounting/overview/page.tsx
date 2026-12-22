import { AutoRefresh } from "@/components/auto-refresh";
import Link from "next/link";
import { loadAccountingOverview } from "@/lib/accounting-workspace";
import { nis } from "@/lib/money";
import "@/components/admin-shop-operations.css";

const count = new Intl.NumberFormat("ar-PS-u-nu-latn");
export default async function AccountingOverview() {
 const s = await loadAccountingOverview();
 return <section className="shop-ops" dir="rtl">
  <header><p className="eyebrow">مساحة المحاسب</p><h1>المتابعة اليومية</h1><p>ابدأ بالطلبات التي تحتاج مراجعة والورديات المفتوحة، ثم راجع التحصيل والكشوف.</p><AutoRefresh label="تحديث البيانات" /></header>
  <section className="card" aria-labelledby="work-queue"><h2 id="work-queue">المهام والأرصدة الحالية</h2>
   <dl className="shop-ops-meta">
    <div><dt>المتبقي على الذمم المؤهّلة</dt><dd><bdi>{nis(s.balance)}</bdi> · {count.format(s.shops)} محل</dd><dd><Link href="/accounting/control">عرض أرصدة المحلات</Link></dd></div>
    <div><dt>طلبات آجلة تحتاج مراجعة</dt><dd>{count.format(s.review)}</dd><dd><Link href="/accounting/receivables?status=review">فتح قائمة المراجعة</Link></dd></div>
    <div><dt>النقد المتوقع في الورديات المفتوحة</dt><dd><bdi>{nis(s.cashInHand)}</bdi> · {count.format(s.openShifts)} وردية</dd><dd><Link href="/accounting/shifts">مراجعة الورديات</Link></dd></div>
    <div><dt>ورديات مفتوحة عليها تنبيه</dt><dd>{count.format(s.alertShifts)}</dd><dd><Link href="/accounting/shifts">عرض حالة الورديات</Link></dd></div>
   </dl><p>النقد المتوقع في الورديات ليس نقدًا مستلمًا لدى المحاسب. الذمم تحتاج مطابقة الإيصالات القديمة غير المسجّلة.</p>
  </section>
  <section className="card"><h2>روابط العمل</h2><nav className="shop-ops-actions" aria-label="إجراءات المحاسب">
   <Link className="btn btn-primary" href="/accounting/receivables">تسجيل دفعة ذمة</Link>
   <Link className="btn btn-secondary" href="/accounting/control?view=receipts">سجل دفعات الذمم</Link>
   <Link className="btn btn-secondary" href="/accounting/statements">كشف حساب محل</Link>
   <Link className="btn btn-secondary" href="/accounting">المبيعات والتحصيل</Link>
   <Link className="btn btn-secondary" href="/accounting/shifts?status=closed">الورديات المسوّاة</Link>
  </nav></section>
 </section>;
}
