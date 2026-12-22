import Link from "next/link";
import { buildCartLines, calculateCartTotals, type CartProduct, type CartState } from "@/lib/cart";
import "./cart-bar.css";

const money = new Intl.NumberFormat("ar-PS-u-nu-latn", { style: "currency", currency: "ILS" });

export function CartBar({ products, cart }: { products: CartProduct[]; cart: CartState }) {
  const lines = buildCartLines(products, cart);
  if (!lines.length) return null;
  const { total } = calculateCartTotals(lines);
  return <Link className="retailer-cart-bar" href="/retailer/cart"><span>{lines.length} أصناف · <bdi>{money.format(total)}</bdi></span><strong>أكمل الطلب ←</strong></Link>;
}
