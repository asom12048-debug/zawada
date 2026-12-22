import { requireRole } from "@/lib/authorize";
import { storefrontProducts } from "@/lib/storefront";
import { PurchaseCart } from "@/components/purchase-cart";

export default async function CartPage() {
  const session = await requireRole(["RETAILER"]);
  const products = await storefrontProducts();
  return <PurchaseCart key={session.user.id} products={products} scope={session.user.id} />;
}
