import { summarizeStock } from "@/lib/warehouse-stock-summary";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { DataTable, DataTableShell } from "@/components/ui/forms-tables";
import { EmptyState } from "@/components/ui/workspace-elements";

export const dynamic = "force-dynamic";

export default async function WarehouseDashboard() {
  const negativeWhere = { quantity: { lt: 0 }, product: { isActive: true } } as const;
  const [warehouses, products, totals, movements, negativeBalances, negativeBalanceCount] = await Promise.all([
    prisma.warehouse.findMany({
      where: { status: "ACTIVE" },
      include: { locations: { where: { isActive: true } }, balances: true },
      orderBy: { name: "asc" },
    }),
    prisma.product.findMany({
      where: { isActive: true },
      select: { id: true, name: true, sku: true },
      orderBy: { name: "asc" },
    }),
    // Intentionally aggregate across every warehouse, including inactive ones.
    prisma.stockBalance.groupBy({
      by: ["productId", "bucket"],
      where: { product: { isActive: true } },
      _sum: { quantity: true },
    }),
    prisma.stockMovement.findMany({
      include: { product: true, warehouse: true, location: true },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
    prisma.stockBalance.findMany({
      where: negativeWhere,
      select: {
        id: true,
        quantity: true,
        bucket: true,
        product: { select: { name: true, sku: true } },
        warehouse: { select: { name: true, code: true } },
        location: { select: { code: true } },
        lot: { select: { lotNumber: true } },
      },
      orderBy: [{ quantity: "asc" }, { updatedAt: "desc" }],
      take: 20,
    }),
    prisma.stockBalance.count({ where: negativeWhere }),
  ]);

  const { totalAvailable, totalReserved, lowStock } = summarizeStock(products.map(product => product.id), totals);
  const byId = new Map(products.map(product => [product.id, product]));

  return (
    <main className="warehouse-page">
      <header className="warehouse-hero">
        <div>
          <p className="eyebrow">مركز عمليات المستودعات</p>
          <h2>المخزون تحت السيطرة، من الاستلام حتى التسليم</h2>
          <p>رصيد لحظي موثق بالحركات، وحجز منفصل للطلبات، ومراقبة للمرتجعات والتالف.</p>
          <p>المؤشرات الإجمالية تشمل جميع المستودعات، النشطة وغير النشطة. جدول المستودعات أدناه يعرض المستودعات النشطة فقط.</p>
          <div className="hero-actions">
            <Link className="btn btn-primary" href="/admin/warehouse/receipts/new">إدخال استلام جديد</Link>
            <Link className="btn btn-secondary" href="/admin/warehouse/new">إنشاء مستودع</Link>
          </div>
        </div>
        <div className="warehouse-health">
          <strong>{warehouses.length}</strong><span>مستودعات فعالة</span>
          <strong>{products.length}</strong><span>أصناف نشطة</span>
        </div>
      </header>

      <section className="grid-auto" aria-label="مؤشرات المخزون الإجمالية لكل المستودعات">
        <article className="metric"><span className="metric-label">المتاح للبيع · كل المستودعات</span><strong className="metric-value">{totalAvailable.toLocaleString("ar")}</strong></article>
        <article className="metric"><span className="metric-label">المحجوز للطلبات · كل المستودعات</span><strong className="metric-value">{totalReserved.toLocaleString("ar")}</strong></article>
        <article className="metric"><span className="metric-label">أصناف منخفضة المخزون</span><strong className="metric-value">{lowStock.length.toLocaleString("ar")}</strong></article>
        <article className="metric"><span className="metric-label">أرصدة سالبة · استثناءات</span><strong className="metric-value">{negativeBalanceCount.toLocaleString("ar")}</strong></article>
        <article className="metric"><span className="metric-label">حركات حديثة</span><strong className="metric-value">{movements.length.toLocaleString("ar")}</strong></article>
      </section>

      <section className="warehouse-grid">
        {warehouses.length ? (
          <DataTableShell label="المستودعات والأرصدة">
            <DataTable>
              <caption>المستودعات النشطة · مجموع الأرصدة في جميع حالات المخزون لكل مستودع</caption>
              <thead><tr><th scope="col">المستودع</th><th scope="col">المدينة والرمز</th><th scope="col">مجموع الأرصدة</th><th scope="col">المواقع الفعالة</th></tr></thead>
              <tbody>{warehouses.map(warehouse => (
                <tr key={warehouse.id}>
                  <th scope="row">{warehouse.name}</th>
                  <td>{warehouse.city} · <bdi>{warehouse.code}</bdi></td>
                  <td>{warehouse.balances.reduce((sum, balance) => sum + balance.quantity, 0).toLocaleString("ar")}</td>
                  <td>{warehouse.locations.length.toLocaleString("ar")}</td>
                </tr>
              ))}</tbody>
            </DataTable>
          </DataTableShell>
        ) : <EmptyState title="لم يُنشأ مستودع بعد" description="أنشئ مستودعًا لبدء تسجيل المواقع والأرصدة." />}

        {lowStock.length ? (
          <DataTableShell label="تنبيهات إعادة التوريد">
            <DataTable>
              <caption>أصناف متاحة بكمية 10 أو أقل · جميع المستودعات</caption>
              <thead><tr><th scope="col">الصنف</th><th scope="col">رمز الصنف</th><th scope="col">المتاح</th><th scope="col">المحجوز</th></tr></thead>
              <tbody>{lowStock.slice(0, 10).map(({ productId, available, reserved }) => {
                const product = byId.get(productId);
                if (!product) return null;
                return <tr key={product.id}><th scope="row">{product.name}</th><td><bdi>{product.sku}</bdi></td><td><span className={available <= 0 ? "badge badge-danger" : "badge badge-warning"}>{available.toLocaleString("ar")}</span></td><td>{reserved.toLocaleString("ar")}</td></tr>;
              })}</tbody>
            </DataTable>
          </DataTableShell>
        ) : <EmptyState title="لا توجد تنبيهات مخزون" description="كل الأصناف النشطة أعلى من حد التنبيه الحالي." />}
      </section>

      <section aria-label="استثناءات سلامة المخزون">
        {negativeBalanceCount > 0 ? (
          <DataTableShell label="استثناءات سلامة المخزون">
            <DataTable>
              <caption>أرصدة سالبة فعلية من سجل المخزون؛ لم يتم تصفيرها أو تعديلها تلقائيًا. يعرض الجدول أول 20 استثناءً من أصل {negativeBalanceCount}.</caption>
              <thead><tr><th scope="col">الصنف</th><th scope="col">المستودع والموقع</th><th scope="col">الحالة</th><th scope="col">رقم التشغيلة</th><th scope="col">الرصيد السالب</th></tr></thead>
              <tbody>{negativeBalances.map(balance => (
                <tr key={balance.id}>
                  <th scope="row">{balance.product.name}<small><bdi>{balance.product.sku}</bdi></small></th>
                  <td>{balance.warehouse.name} · <bdi>{balance.warehouse.code}</bdi><small><bdi>{balance.location.code}</bdi></small></td>
                  <td>{balance.bucket}</td>
                  <td>{balance.lot?.lotNumber ?? "—"}</td>
                  <td><span className="badge badge-danger">{balance.quantity.toLocaleString("ar")}</span></td>
                </tr>
              ))}</tbody>
            </DataTable>
          </DataTableShell>
        ) : <EmptyState title="لا توجد أرصدة سالبة" description="لم يتم العثور على أرصدة سالبة للأصناف النشطة في أي مستودع." />}
      </section>

      {movements.length ? (
        <DataTableShell label="آخر حركات المخزون">
          <DataTable>
            <caption>أثر تدقيق للحركات المنشورة</caption>
            <thead><tr><th scope="col">المنتج</th><th scope="col">المستودع والموقع</th><th scope="col">نوع الحركة</th><th scope="col">الكمية</th><th scope="col">الرصيد قبل وبعد</th></tr></thead>
            <tbody>{movements.map(movement => (
              <tr key={movement.id}>
                <th scope="row">{movement.product.name}<small><bdi>{movement.product.sku}</bdi></small></th>
                <td>{movement.warehouse.name}<small><bdi>{movement.location.code}</bdi></small></td>
                <td>{movement.type}</td>
                <td>{movement.quantity.toLocaleString("ar")}</td>
                <td>{movement.balanceBefore.toLocaleString("ar")} ← {movement.balanceAfter.toLocaleString("ar")}</td>
              </tr>
            ))}</tbody>
          </DataTable>
        </DataTableShell>
      ) : <EmptyState title="لا توجد حركات مخزون" description="ستظهر الحركات المنشورة بعد الاستلام أو الحجز أو التسليم." />}
    </main>
  );
}
