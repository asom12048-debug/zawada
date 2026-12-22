import { requireRole } from "@/lib/authorize";
import { HasadWorkspace } from "@/components/hasad-workspace";
import "@/app/hasad-reference.css";
import "./zawada.css";

export default async function RetailerLayout({ children }: { children: React.ReactNode }) {
  await requireRole(["RETAILER"]);
  return <div className="zawada-retailer"><HasadWorkspace variant="retailer" brand="زوّادة" title="مساحة التاجر" links={[
    { href: "/retailer", label: "الرئيسية", icon: "home" },
    { href: "/retailer/catalog", label: "المنتجات", icon: "box" },
    { href: "/retailer/cart", label: "سلة الطلب", icon: "receipt" },
    { href: "/retailer/orders", label: "طلباتي", icon: "truck" },
    { href: "/retailer/profile", label: "حسابي", icon: "shield" },
  ]}>{children}</HasadWorkspace></div>;
}
