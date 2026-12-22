import Link from "next/link";
import { HasadOfferCarousel } from "@/components/hasad-offer-carousel";
import { QuickOrder } from "@/components/quick-order";
import { ReorderButton } from "@/components/reorder-button";
import { requireRole } from "@/lib/authorize";
import { nis } from "@/lib/money";
import { formatDate, orderStatusLabel } from "@/lib/presentation";
import { prisma } from "@/lib/prisma";
import { storefrontProducts, storefrontSettings } from "@/lib/storefront";
import "./quick-home.css";

export default async function Page() {
  const session = await requireRole(["RETAILER"]);
  const [settings, products, orders] = await Promise.all([
    storefrontSettings(),
    storefrontProducts(),
    prisma.order.findMany({ where: { retailer: { ownerId: session.user.id } }, select: { id: true, status: true, createdAt: true, finalPayableCod: true, items: { select: { productId: true, quantity: true } } }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  const last = orders[0];
  const active = orders.find(order => order.status === "PENDING_PROCUREMENT" || order.status === "LOADED_ON_VEHICLE");

  const ordered = new Map<string, number>();
  for (const order of orders) for (const item of order.items) ordered.set(item.productId, (ordered.get(item.productId) ?? 0) + item.quantity);
  const available = new Set(products.map(product => product.id));
  const usual = [...ordered].filter(([id]) => available.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => id);

  const offers = products.filter(p => p.offerEnabled && Number(p.discountPercentage) > 0).sort((a,b) => Number(b.discountPercentage) - Number(a.discountPercentage)).slice(0,6);

  return <div className="quick-home">
    <h1>اطلب بضاعتك</h1>
    {active && <Link className="quick-status" href={`/retailer/orders/${active.id}`}><span>{orderStatusLabel(active.status)}</span><strong><bdi>{nis(active.finalPayableCod)}</bdi> · تتبّع الطلب ←</strong></Link>}
    {last && <section className="quick-reorder"><div><h2>آخر طلب</h2><p>{formatDate(last.createdAt)} · {last.items.length} أصناف</p></div><ReorderButton items={last.items} label="كرّر آخر طلب"/></section>}
    <QuickOrder products={products} usualIds={usual.length ? usual : products.slice(0, 6).map(product => product.id)} title={usual.length ? "أصنافك المعتادة" : "ابدأ طلبك"}/>
    <HasadOfferCarousel {...settings} offers={offers} />
  </div>;
}
