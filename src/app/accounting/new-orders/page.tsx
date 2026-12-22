import { AutoRefresh } from "@/components/auto-refresh";
import Link from "next/link";
import { loadAccountantNewOrders } from "@/lib/accountant-new-orders";
import { nis } from "@/lib/money";
import { formatDate } from "@/lib/presentation";
import "@/components/admin-shop-operations.css";

const labels: Record<string, string> = { PENDING_PROCUREMENT: "بانتظار التجهيز", LOADED_ON_VEHICLE: "محمّل للتوصيل" };
export default async function AccountantNewOrders({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
 const params = await searchParams;
 const { page, rows, hasNext } = await loadAccountantNewOrders(params.page);
 return <section className="shop-ops" dir="rtl">
  <header><h1>الطلبات الجديدة</h1><p>طلبات قيد التجهيز أو التوصيل. لا تدخل هذه القائمة ضمن المبيعات المسلّمة أو التحصيل.</p></header>
  <div className="shop-ops-actions"><Link href="/accounting/overview">المتابعة اليومية</Link><Link href="/accounting">التقارير المالية</Link><AutoRefresh /></div>
  <section className="card shop-ops-table"><h2>الطلبات المفتوحة</h2>
   {rows.length ? <table><thead><tr><th scope="col">رقم الطلب</th><th scope="col">المحل</th><th scope="col">وقت الإنشاء</th><th scope="col">الحالة</th><th scope="col">المبلغ</th></tr></thead><tbody>
    {rows.map(row => <tr key={row.id}><th scope="row"><bdi>{row.id}</bdi></th><td>{row.retailer.shopName}</td><td>{formatDate(row.createdAt)}</td><td>{labels[row.status] ?? row.status}</td><td><bdi>{nis(row.finalPayableCod)}</bdi></td></tr>)}
   </tbody></table> : <p>لا توجد طلبات جديدة حاليًا.</p>}
  </section>
  <nav className="shop-ops-actions" aria-label="صفحات الطلبات">{page > 1 && <Link href={`/accounting/new-orders?page=${page - 1}`}>السابق</Link>}<span>صفحة {page}</span>{hasNext && <Link href={`/accounting/new-orders?page=${page + 1}`}>التالي</Link>}</nav>
 </section>;
}
