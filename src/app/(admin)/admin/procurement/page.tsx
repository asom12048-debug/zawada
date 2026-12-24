import { AutoRefresh } from "@/components/auto-refresh";
import { buildProcurementSummary } from "@/lib/procurement";
import { prisma } from "@/lib/prisma";

export default async function ProcurementPage() {
  const items = await prisma.orderItem.findMany({
    where: { order: { status: "PENDING_PROCUREMENT" } },
    select: {
      orderId: true,
      productId: true,
      quantity: true,
      product: { select: { sku: true, name: true, unitSize: true, supplierId: true, supplier: { select: { name: true, phone: true, contactPerson: true } } } },
    },
  });
  const suppliers = buildProcurementSummary(items);
  const totalQuantity = suppliers.reduce((sum, supplier) => sum + supplier.totalQuantity, 0);
  const uniqueProducts = suppliers.reduce((sum, supplier) => sum + supplier.products.length, 0);

  return (
    <div className="procurement-page">
      <section className="procurement-hero">
        <div><p className="eyebrow">تجميع الطلب المبكر</p><h1>كشف مشتريات الصباح</h1><p>قائمة موحدة حسب المورد مبنية على الطلبات التي ما زالت بانتظار التجهيز، لتقليل التكرار وتسريع التواصل والاستلام.</p><AutoRefresh /></div>
        <div className="procurement-totals"><div><span>الموردون</span><strong>{suppliers.length}</strong></div><div><span>الأصناف</span><strong>{uniqueProducts}</strong></div><div><span>الوحدات المطلوبة</span><strong>{totalQuantity}</strong></div></div>
      </section>

      {suppliers.length === 0 ? (
        <section className="procurement-empty"><span aria-hidden="true">✓</span><h3>لا توجد مشتريات معلقة</h3><p>لا توجد أصناف ضمن طلبات بحالة انتظار المشتريات حاليًا.</p></section>
      ) : (
        <div className="procurement-suppliers">
          {suppliers.map((supplier, supplierIndex) => (
            <section className="procurement-card" key={supplier.supplierId}>
              <header><div className="procurement-sequence">{supplierIndex + 1}</div><div><p className="eyebrow">مورد</p><h3>{supplier.supplier}</h3><p>{supplier.contactPerson ? `جهة الاتصال: ${supplier.contactPerson}` : "لا توجد جهة اتصال مسجلة"}{supplier.phone ? ` · ${supplier.phone}` : ""}</p></div><div className="procurement-supplier-total"><span>إجمالي الوحدات</span><strong>{supplier.totalQuantity}</strong></div></header>
              <div className="procurement-table" role="table" aria-label={`مشتريات ${supplier.supplier}`}>
                <div className="procurement-row procurement-head" role="row"><span>الصنف</span><span>الوحدة</span><span>الطلبات</span><span>الكمية</span></div>
                {supplier.products.map((product) => <div className="procurement-row" role="row" key={product.productId}><div><strong>{product.name}</strong><small>{product.sku}</small></div><span data-label="الوحدة">{product.unitSize}</span><span data-label="الطلبات">{product.orderCount}</span><strong data-label="الكمية">{product.quantity}</strong></div>)}
              </div>
              <footer><span>راجع الكميات مع المورد قبل اعتماد الشراء والاستلام.</span><span className="badge badge-info">مهيأ للطباعة</span></footer>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
