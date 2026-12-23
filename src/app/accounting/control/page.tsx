import Link from "next/link";
import {
  balanceColumns,
  loadAccountingControl,
  receiptColumns,
  receiptMethod,
  type ControlParams,
} from "@/lib/accounting-control";
import { nis } from "@/lib/money";
import { formatDate } from "@/lib/presentation";
import { DataTable, DataTableShell } from "@/components/ui/forms-tables";
import { EmptyState, PageHeader } from "@/components/ui/workspace-elements";
import "@/components/admin-shop-operations.css";

const count = new Intl.NumberFormat("ar-PS-u-nu-latn");

export default async function AccountingControlPage({ searchParams }: { searchParams: Promise<ControlParams> }) {
  const report = await loadAccountingControl(await searchParams);
  const { view, filters, hasNext } = report;
  const applied = {
    view,
    q: filters.q,
    ...(view === "receipts" ? { days: String(filters.days), method: filters.method } : {}),
  };
  const path = "/accounting/control";
  const link = (page: number) => `${path}?${new URLSearchParams({ ...applied, page: String(page) })}`;
  const columns = view === "balances" ? balanceColumns : receiptColumns;
  const toolbar = (
    <>
      <nav aria-label="تقارير المتابعة" className="shop-ops-actions">
        <Link className="btn btn-secondary" aria-current={view === "balances" ? "page" : undefined} href={path}>أرصدة المحلات</Link>
        <Link className="btn btn-secondary" aria-current={view === "receipts" ? "page" : undefined} href={`${path}?view=receipts`}>سجل التحصيلات التاريخية</Link>
        <Link className="btn btn-secondary" href="/accounting/receivables?status=review">تحتاج مراجعة</Link>
      </nav>
      <form className="form-grid" method="get" action={path} key={new URLSearchParams(applied).toString()}>
        <input type="hidden" name="view" value={view} />
        <label>
          {view === "balances" ? "اسم المحل" : "المحل أو الطلب أو مرجع الإيصال"}
          <input name="q" type="search" maxLength={100} defaultValue={filters.q} />
        </label>
        {view === "receipts" && (
          <>
            <label>
              الفترة
              <select name="days" defaultValue={String(filters.days)}>
                <option value="7">آخر ٧ أيام</option>
                <option value="30">آخر ٣٠ يومًا</option>
                <option value="90">آخر ٩٠ يومًا</option>
              </select>
            </label>
            <label>
              طريقة التحصيل التاريخية
              <select name="method" defaultValue={filters.method}>
                <option value="">الكل</option>
                <option value="CASH">نقدًا</option>
                <option value="BANK_TRANSFER">تحويل بنكي تاريخي</option>
              </select>
            </label>
          </>
        )}
        <button className="btn btn-primary" type="submit">عرض النتائج</button>
        <Link className="btn btn-secondary" href={`${path}?view=${view}`}>مسح الفلاتر</Link>
        <a className="btn btn-secondary" href={`/api/accountant/control-export?${new URLSearchParams(applied)}`}>تصدير CSV</a>
      </form>
    </>
  );

  return (
    <section className="shop-ops" dir="rtl">
      <PageHeader
        title="متابعة الأرصدة والتحصيلات"
        description={view === "balances" ? "راجع الأرصدة التاريخية حسب المحل. الطلبات الجديدة نقدية عند التسليم." : "راجع وطابق التحصيلات المسجّلة وإيصالاتها."}
      />
      {report.rows.length ? (
        <DataTableShell label={view === "balances" ? "أرصدة المحلات" : "سجل التحصيلات التاريخية"} toolbar={toolbar}>
          <DataTable>
            <caption>{view === "balances" ? "الأرصدة المفتوحة حسب المحل (شيكل)" : "سجل تحصيلات الذمم"}</caption>
            <thead>
              <tr>
                {columns.map(column => (
                  <th key={column} scope="col">{view === "receipts" && column === receiptColumns[0] ? "وقت التسجيل" : column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.view === "balances"
                ? report.rows.map(row => (
                    <tr key={row.id}>
                      <th scope="row"><Link href={`/accounting/receivables?${new URLSearchParams({ store: row.id })}`}>{row.shop}</Link></th>
                      <td>{count.format(row.orders)}</td>
                      {[row.remaining, row.recent, row.middle, row.older, row.oldest].map((amount, index) => (
                        <td key={index}><bdi>{nis(amount)}</bdi></td>
                      ))}
                    </tr>
                  ))
                : report.rows.map(row => (
                    <tr key={row.id}>
                      <td>{formatDate(row.createdAt)}</td>
                      <td>{row.shop}</td>
                      <td><Link href={`/accounting/receivables/${encodeURIComponent(row.orderId)}`}><bdi>{row.orderId}</bdi></Link></td>
                      <td><bdi>{nis(row.amount)}</bdi></td>
                      <td>{receiptMethod(row.method)}</td>
                      <td><bdi>{row.reference}</bdi></td>
                      <td>{row.actor}</td>
                    </tr>
                  ))}
            </tbody>
          </DataTable>
        </DataTableShell>
      ) : (
        <>
          <div className="form-surface">{toolbar}</div>
          <EmptyState title="لا توجد نتائج مطابقة" description="غيّر البحث أو الفلاتر لعرض سجلات أخرى." />
        </>
      )}
      <nav aria-label="صفحات التقرير" className="shop-ops-actions">
        {filters.page > 1 && <Link href={link(filters.page - 1)}>السابق</Link>}
        <span>صفحة {count.format(filters.page)}</span>
        {hasNext && <Link href={link(filters.page + 1)}>التالي</Link>}
      </nav>
    </section>
  );
}
