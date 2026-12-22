import Link from "next/link";
import { AdminSupplierForm } from "@/components/admin-supplier-form";
import { requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function SuppliersPage() {
  await requireRole(["ADMIN"]);
  const suppliers = await prisma.supplier.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      phone: true,
      address: true,
      contactPerson: true,
      _count: { select: { products: true, purchaseOrders: true } },
    },
  });

  return (
    <main className="admin-list-page">
      <header className="section-header">
        <div>
          <p className="eyebrow">إدارة الموردين</p>
          <h1>الموردون</h1>
          <p>سجّل المورد مرة واحدة، ثم اربطه بالأصناف وسندات الاستلام والمشتريات.</p>
        </div>
        <nav className="shop-ops-actions" aria-label="روابط الموردين">
          <Link className="btn btn-secondary" href="/admin/products/new">إضافة صنف</Link>
          <Link className="btn btn-secondary" href="/admin/warehouse/receipts/new">استلام بضاعة</Link>
        </nav>
      </header>

      <section className="card">
        <h2>إضافة مورد جديد</h2>
        <AdminSupplierForm />
      </section>

      <section className="card">
        <h2>دليل الموردين ({suppliers.length})</h2>
        {suppliers.length === 0 ? (
          <p className="empty-state">لا يوجد موردون بعد. أضف أول مورد للبدء بإدخال الأصناف واستلام البضاعة.</p>
        ) : (
          <div className="supplier-directory">
            {suppliers.map((supplier) => (
              <article className="card" key={supplier.id}>
                <h3>{supplier.name}</h3>
                <p>{supplier.contactPerson || "لا يوجد مسؤول تواصل مسجل"}</p>
                <p>{supplier.phone || "لا يوجد هاتف"}{supplier.address ? ` · ${supplier.address}` : ""}</p>
                <small>{supplier._count.products} صنف · {supplier._count.purchaseOrders} أمر شراء</small>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
