import Link from "next/link";
import { GoodsReceiptForm } from "@/components/warehouse/goods-receipt-form";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function NewReceiptPage() {
  const [suppliers, products, warehouses] = await Promise.all([
    prisma.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.product.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }], select: { id: true, name: true, sku: true, isActive: true } }),
    prisma.warehouse.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, locations: { where: { isActive: true, type: "RECEIVING" }, select: { id: true, name: true, code: true } } } }),
  ]);
  return (
    <main className="warehouse-page">
      <div className="section-header">
        <div><p className="eyebrow">استلام المورد</p><h1>إدخال بضاعة جديدة</h1><p>يمكن استلام الصنف كمسودة قبل نشره للمحلات؛ الاستلام لا ينشره تلقائيًا.</p></div>
        <Link className="btn btn-secondary" href="/admin/suppliers">إدارة الموردين</Link>
      </div>
      {!suppliers.length && <div className="inline-alert danger">لا يوجد موردون. أضف المورد أولًا من <Link href="/admin/suppliers">صفحة الموردين</Link>.</div>}
      <section className="card"><GoodsReceiptForm suppliers={suppliers} products={products.map(p => ({ id: p.id, name: p.name, meta: p.isActive ? p.sku : `${p.sku} · مسودة غير منشورة` }))} warehouses={warehouses.map(w => ({ id: w.id, name: w.name, locations: w.locations.map(l => ({ id: l.id, name: l.name, meta: l.code })) }))} /></section>
    </main>
  );
}
