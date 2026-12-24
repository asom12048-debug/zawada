import { FulfillmentBoard } from "@/components/warehouse/fulfillment-board";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function FulfillmentPage() {
  const [orders, warehouses] = await Promise.all([
    prisma.order.findMany({ where: { status: { in: ["PENDING_PROCUREMENT", "LOADED_ON_VEHICLE"] } }, include: { retailer: true, items: { include: { product: true } }, fulfillment: true }, orderBy: { createdAt: "asc" }, take: 100 }),
    prisma.warehouse.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const cards = orders.filter((order) => order.fulfillment?.status !== "CANCELLED").map((order) => ({ id: order.id, store: order.retailer.shopName, city: `${order.retailer.city} - ${order.retailer.zone}`, createdAt: order.createdAt.toISOString(), status: order.status, fulfillmentStatus: order.fulfillment?.status, warehouseId: order.fulfillment?.warehouseId, items: order.items.map((item) => ({ name: item.product.name, sku: item.product.sku, quantity: item.quantity })) }));
  return <main className="warehouse-page"><div className="section-header"><div><p className="eyebrow">تنفيذ الطلبات</p><h1>حجز وتجهيز الطلبات</h1><p>نفّذ الطلبات حسب أولوية إنشائها، واحجز الكمية من المخزون قبل نقلها إلى منطقة الجاهز.</p></div><span className={`badge ${warehouses.length ? "badge-success" : "badge-danger"}`}>{warehouses.length ? `${warehouses.length} مستودع فعال` : "لا يوجد مستودع فعال"}</span></div>{warehouses.length === 0 && <div className="inline-alert danger" role="alert">لا يمكن بدء حجز جديد قبل تفعيل مستودع واحد على الأقل. الطلبات المحجوزة سابقًا ما زالت قابلة للمراجعة.</div>}<FulfillmentBoard orders={cards} warehouses={warehouses} /></main>;
}
