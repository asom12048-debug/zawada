"use client";
import Link from "next/link";
import { MAX_CART_QUANTITY, type CartProduct } from "@/lib/cart";
import { catalogProductPath } from "@/lib/catalog-product-path";
import { CartBar } from "./cart-bar";
import { useRetailerCart } from "./use-retailer-cart";
import { QuantityStepper } from "./ui/quantity-stepper";

type Product = CartProduct & { name: string; unitSize: string };
const money = new Intl.NumberFormat("ar-PS-u-nu-latn", { style: "currency", currency: "ILS" });

export function QuickOrder({ products, usualIds, title }: { products: Product[]; usualIds: string[]; title: string }) {
  const { cart, error, setQuantity } = useRetailerCart();
  const rows = usualIds.flatMap(id => products.filter(product => product.id === id));
  return <>
    <section className="quick-items" aria-labelledby="quick-items-title">
      <header><h2 id="quick-items-title">{title}</h2><Link href="/retailer/catalog">كل المنتجات</Link></header>
      {error && <p className="inline-alert danger" role="alert">{error}</p>}
      {rows.length ? <ul>{rows.map(product => <li key={product.id}>
        <div><Link href={catalogProductPath(product.id)} prefetch={false}>{product.name}</Link><small>{product.unitSize}</small><strong><bdi>{money.format(Number(product.netPrice))}</bdi></strong></div>
        {cart[product.id] ? <QuantityStepper value={cart[product.id]} label={product.name} max={MAX_CART_QUANTITY} onChange={value => setQuantity(product.id, value)}/> : <button type="button" className="btn btn-primary" aria-label={`أضف للسلة: ${product.name}`} onClick={() => setQuantity(product.id, 1)}>أضف</button>}
      </li>)}</ul> : <p>ما في منتجات متاحة حاليًا.</p>}
    </section>
    <CartBar products={products} cart={cart}/>
  </>;
}
