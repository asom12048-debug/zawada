"use client";
import { useEffect, useState } from "react";
import { parseCart, serializeCart, setCartQuantity, type CartState } from "@/lib/cart";

export const RETAILER_CART_KEY = "jit-retailer-cart";

/** The retailer cart saved in this browser, kept in step with other tabs. */
export function useRetailerCart() {
  const [cart, setCart] = useState<CartState>({});
  const [error, setError] = useState("");
  useEffect(() => {
    try { setCart(parseCart(localStorage.getItem(RETAILER_CART_KEY))); } catch { setError("تعذر قراءة السلة من هذا المتصفح."); }
    const sync = (event: StorageEvent) => { if (event.key === RETAILER_CART_KEY || event.key === null) setCart(parseCart(event.newValue)); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function setQuantity(productId: string, quantity: number) {
    try {
      const next = setCartQuantity(parseCart(localStorage.getItem(RETAILER_CART_KEY)), productId, quantity);
      localStorage.setItem(RETAILER_CART_KEY, serializeCart(next));
      setCart(next);
      setError("");
    } catch { setError("تعذر حفظ السلة في هذا المتصفح."); }
  }
  return { cart, error, setQuantity };
}
