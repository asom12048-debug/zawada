import { RetailerStore } from "@/components/retailer-store";
import { RetailerDashboardMetrics } from "@/components/retailer-dashboard-metrics";
import { HasadOfferCarousel } from "@/components/hasad-offer-carousel";
import { requireRole } from "@/lib/authorize";
import { storefrontProducts, storefrontSettings } from "@/lib/storefront";

export default async function Page() {
  const session = await requireRole(["RETAILER"]);
  const [settings, products] = await Promise.all([storefrontSettings(), storefrontProducts()]);
  const offers = products.filter(p => p.offerEnabled && Number(p.discountPercentage) > 0).sort((a,b) => Number(b.discountPercentage) - Number(a.discountPercentage)).slice(0,6);
  const productImages = Object.fromEntries(products.flatMap(product => product.imageUrl ? [[product.id, product.imageUrl]] : []));
  const storeProducts = products.map(({ id, name, category, unitSize, wholesalePrice, discountPercentage, cashbackPercentage, netPrice }) => ({ id, name, category, unitSize, wholesalePrice, discountPercentage, cashbackPercentage, netPrice }));
  return <><HasadOfferCarousel {...settings} offers={offers} /><RetailerDashboardMetrics ownerId={session.user.id} /><RetailerStore key={session.user.id} scope={session.user.id} initialProducts={storeProducts} productImages={productImages} /></>;
}
