"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cartUnitCount, MAX_CART_QUANTITY, parseCart, serializeCart, setCartQuantity, type CartState } from "@/lib/cart";
import { retailerCartStorageKey } from "@/lib/retailer-cart-storage";

export function CatalogProductOrder({ productId, scope }: { productId: string; scope: string }) {
  const cartKey = retailerCartStorageKey(scope);
  const [cart, setCart] = useState<CartState>({});
  const [amount, setAmount] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    function sync() {
      try { setCart(parseCart(localStorage.getItem(cartKey))); setLoaded(true); }
      catch { setLoaded(false); setStatus("تعذّر قراءة السلة من هذا المتصفح."); }
    }
    function onStorage(event: StorageEvent) { if (event.key === cartKey || event.key === null) sync(); }
    sync(); window.addEventListener("storage", onStorage); window.addEventListener("pageshow", sync);
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener("pageshow", sync); };
  }, [cartKey]);
  const current = cart[productId] ?? 0;
  const remaining = Math.max(0, MAX_CART_QUANTITY - current);
  const selected = Math.min(amount, remaining);
  function add() {
    try {
      const latest = parseCart(localStorage.getItem(cartKey));
      const before = latest[productId] ?? 0;
      const next = setCartQuantity(latest, productId, before + selected);
      const added = next[productId] - before;
      if (added <= 0) { setCart(latest); setStatus("وصلت للحد الأعلى لهذا الصنف في السلة."); return; }
      localStorage.setItem(cartKey, serializeCart(next));
      setCart(next); setAmount(1); setStatus(`تمت إضافة ${added} علبة إلى السلة.`);
    } catch { setStatus("تعذّر حفظ السلة في هذا المتصفح."); }
  }
  return <section className="catalog-detail-order" aria-label="طلب الصنف">
    <p>الكمية في السلة: <bdi>{current}</bdi></p>
    <div className="catalog-detail-quantity" aria-label="الكمية المراد إضافتها">
      <span>عدد العلب للإضافة</span>
      <button type="button" aria-label="إنقاص عدد العلب" disabled={!loaded || selected <= 1} onClick={() => setAmount(Math.max(1, selected - 1))}>−</button>
      <output aria-label="عدد العلب للإضافة">{selected}</output>
      <button type="button" aria-label="زيادة عدد العلب" disabled={!loaded || selected >= remaining} onClick={() => setAmount(selected + 1)}>+</button>
    </div>
    <div className="catalog-detail-actions"><button type="button" className="btn btn-primary" disabled={!loaded || !selected} onClick={add}>أضف للسلة</button><Link className="btn btn-secondary" href="/retailer/cart">انتقل إلى السلة ({cartUnitCount(cart)})</Link></div>
    {loaded && !remaining && <p>وصلت للحد الأعلى لهذا الصنف. بتقدر تعدّل الكمية من السلة.</p>}
    <p role="status">{status}</p>
  </section>;
}
