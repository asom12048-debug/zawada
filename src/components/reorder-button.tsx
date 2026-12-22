"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ReceiptIcon } from "./ui/icons";
import { apiData, apiErrorMessage } from "@/lib/api-response";
import { parseCart } from "@/lib/cart";

type ReorderItem = { productId: string; quantity: number };
type AvailableProduct = { id: string };

export function ReorderButton({ items, label = "إعادة الطلب" }: { items: ReorderItem[]; label?: string }) {
  const [busy, setBusy] = useState(false);

  async function prepareReorder() {
    if (busy) return;
    const current = parseCart(localStorage.getItem("jit-retailer-cart"));
    if (Object.keys(current).length && !window.confirm("في أصناف بالسلة. بدك تستبدلها بأصناف هالطلب؟")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/products", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiErrorMessage(body, "تعذر التحقق من المنتجات المتاحة حاليًا"));

      const products = apiData<AvailableProduct[]>(body);
      const availableIds = new Set(products.map((product) => product.id));
      const availableItems = items.filter((item) => availableIds.has(item.productId));
      const unavailableCount = items.length - availableItems.length;

      if (!availableItems.length) {
        toast.error("لا تتوفر أصناف هذا الطلب حاليًا لإعادة إضافتها للسلة");
        return;
      }

      const cart = availableItems.reduce<Record<string, number>>((result, item) => {
        result[item.productId] = Math.min(Math.max(item.quantity, 1), 99);
        return result;
      }, {});

      localStorage.setItem("jit-retailer-cart", JSON.stringify(cart));
      sessionStorage.setItem("jit-reorder-result", JSON.stringify({
        addedKinds: availableItems.length,
        addedUnits: availableItems.reduce((sum, item) => sum + Math.min(Math.max(item.quantity, 1), 99), 0),
        unavailableCount,
        createdAt: new Date().toISOString(),
      }));

      if (unavailableCount > 0) {
        toast.warning(`تم استبعاد ${unavailableCount} من الأصناف غير المتاحة حاليًا`);
        await new Promise((resolve) => setTimeout(resolve, 900));
      }

      window.location.assign("/retailer/cart");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر تجهيز إعادة الطلب");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button className="btn btn-primary" type="button" disabled={busy || !items.length} onClick={prepareReorder}>
      <ReceiptIcon width={18} />
      {busy ? "جارٍ تجهيز السلة..." : label}
    </button>
  );
}
