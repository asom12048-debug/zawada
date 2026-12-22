import "@/app/hasad-reference.css";
import "@/app/(retailer)/retailer/zawada.css";
import { notFound } from "next/navigation";
import { HasadWorkspace } from "@/components/hasad-workspace";
import { DialogFocusBridge } from "@/components/dialog-focus-bridge";
import { RetailerStore } from "@/components/retailer-store";

const links = [
  { href: "/retailer", label: "الرئيسية", icon: "home" },
  { href: "/retailer/catalog", label: "كتالوج المنتجات", icon: "box" },
  { href: "/retailer/cart", label: "سلة الطلب", icon: "receipt" },
  { href: "/retailer/orders", label: "طلباتي", icon: "truck" },
  { href: "/retailer/statements", label: "كشوف الحساب", icon: "receipt" },
  { href: "/retailer/rewards", label: "محفظة المكافآت", icon: "chart" },
] as const;

export default function CatalogE2EPage() {
  if (process.env.NODE_ENV === "production" || process.env.PLAYWRIGHT_E2E !== "1") notFound();
  return (
    <div className="zawada-retailer">
      <DialogFocusBridge />
      <HasadWorkspace variant="retailer" title="مساحة التاجر" brand="زوّادة" links={[...links]}>
        <RetailerStore scope="playwright-e2e-retailer" />
      </HasadWorkspace>
    </div>
  );
}
