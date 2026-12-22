import { GoodsReceiptForm } from "@/components/warehouse/goods-receipt-form";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function NewReceiptPage() {
  const [suppliers, products, warehouses] = await Promise.all([
    prisma.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.product.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, sku: true } }),
    prisma.warehouse.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, locations: { where: { isActive: true, type: "RECEIVING" }, select: { id: true, name: true, code: true } } } }),
  ]);
  return <main className="warehouse-page"><div className="section-header"><div><p className="eyebrow">استلام المورد</p><h2>إدخال بضاعة جديدة</h2><p>سند واحد يحدّث الدفعات والرصيد المتاح ودفتر الحركات داخل معاملة واحدة.</p></div></div><section className="card"><GoodsReceiptForm suppliers={suppliers} products={products.map(p => ({ id: p.id, name: p.name, meta: p.sku }))} warehouses={warehouses.map(w => ({ id: w.id, name: w.name, locations: w.locations.map(l => ({ id: l.id, name: l.name, meta: l.code })) }))} /></section></main>;
}
