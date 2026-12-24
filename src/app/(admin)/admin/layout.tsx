import "@/app/warehouse.css";
import "@/app/warehouse-report.css";
import "@/app/admin.css";
import "@/app/procurement.css";
import "@/app/fulfillment.css";
import "@/app/delivery.css";
import "@/app/hasad-reference.css";
import "@/app/admin-workspace.css";
import { requireRole } from "@/lib/authorize";
import { HasadWorkspace } from "@/components/hasad-workspace";
export const dynamic = "force-dynamic";
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
 await requireRole(["ADMIN"]);
 return <HasadWorkspace title="مركز التحكم" brand="زوّادة | الإدارة" links={[
  { href: "/admin", label: "لوحة المؤشرات", icon: "home" },
  { href: "/admin/staff", label: "إدارة الموظفين", icon: "shield" },
  { href: "/admin/accountant-access", label: "صلاحيات متاجر المحاسبين", icon: "shield" },
  { href: "/admin/password-recovery", label: "إدارة كلمات المرور", icon: "shield" },
  { href: "/accounting", label: "الحسابات والتسويات", icon: "receipt" },
  { href: "/admin/suppliers", label: "إدارة الموردين", icon: "truck" },
  { href: "/admin/products", label: "الأصناف والعروض", icon: "box" },
  { href: "/admin/campaigns", label: "الحملات المجدولة", icon: "chart" },
  { href: "/admin/retailer-locations", label: "مواقع المحلات", icon: "truck" },
  { href: "/admin/shop-enrollment", label: "تسجيل المحلات والبونص", icon: "receipt" },
  { href: "/admin/field-shops", label: "متابعة محلات المندوبين", icon: "box" },
  { href: "/admin/product-demand", label: "الطلب على المنتجات", icon: "chart" },
  { href: "/admin/warehouse", label: "المستودعات", icon: "box" },
  { href: "/admin/warehouse/fulfillment", label: "حجز وتجهيز الطلبات", icon: "receipt" },
  { href: "/admin/warehouse/delivery", label: "التحميل والتسليم", icon: "truck" },
  { href: "/admin/warehouse/reports/delivery-proofs", label: "إثباتات التسليم", icon: "shield" },
  { href: "/admin/procurement", label: "المشتريات", icon: "receipt" },
  { href: "/admin/shifts", label: "الورديات", icon: "chart" },
 ]}>{children}</HasadWorkspace>;
}
