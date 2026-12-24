import { LoadingDeliveryBoard } from "@/components/warehouse/loading-delivery-board";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function DeliveryPage() {
  const [fulfillments, drivers] = await Promise.all([
    prisma.orderFulfillment.findMany({ where: { status: { in: ["PICKED", "LOADED"] } }, include: { warehouse: true, order: { include: { retailer: true, deliveryStop: { include: { run: { select: { driverId: true } } } } } }, allocations: { include: { orderItem: true, product: true } } }, orderBy: { updatedAt: "asc" } }),
    prisma.user.findMany({ where: { role: "DRIVER", disabledAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const cards = fulfillments.map((fulfillment) => ({ orderId: fulfillment.orderId, fulfillmentId: fulfillment.id, shiftId: fulfillment.order.shiftId, driverId: fulfillment.order.deliveryStop?.run.driverId ?? "", expectedAmount: fulfillment.order.finalPayableCod.toString(), store: fulfillment.order.retailer.shopName, city: `${fulfillment.order.retailer.city} - ${fulfillment.order.retailer.zone}`, warehouseId: fulfillment.warehouseId, warehouse: fulfillment.warehouse.name, status: fulfillment.status, items: Object.values(fulfillment.allocations.reduce<Record<string, { id: string; name: string; sku: string; quantity: number }>>((result, allocation) => { const previous = result[allocation.orderItemId] ?? { id: allocation.orderItemId, name: allocation.product.name, sku: allocation.product.sku, quantity: 0 }; previous.quantity += allocation.reservedQuantity; result[allocation.orderItemId] = previous; return result; }, {})) }));
  const ready = cards.filter((card) => card.status === "PICKED").length;
  const loaded = cards.filter((card) => card.status === "LOADED").length;
  return <main className="warehouse-page"><div className="section-header"><div><p className="eyebrow">التحميل والتسليم</p><h1>عهدة السائق وإثبات التسليم</h1><p>طابق الأصناف قبل إصدار العهدة، ثم وثّق اسم المستلم وطريقة الدفع والتوقيع والصورة.</p></div><span className="badge badge-info">{ready} جاهز · {loaded} بانتظار الإثبات</span></div>{drivers.length === 0 && ready > 0 && <div className="inline-alert danger" role="alert">لا يوجد سائقون مسجلون لإصدار عهدة جديدة. يمكن متابعة توثيق الطلبات المحمّلة سابقًا.</div>}<LoadingDeliveryBoard cards={cards} drivers={drivers}/></main>;
}
