import "@/app/admin.css";
import "@/app/hasad-reference.css";
import "@/app/accounting-workspace.css";
import { requireRole } from "@/lib/authorize";
import { HasadWorkspace } from "@/components/hasad-workspace";

export default async function AccountingLayout({ children }: { children: React.ReactNode }) {
 const session = await requireRole(["ADMIN", "ACCOUNTANT"]);
 const links: React.ComponentProps<typeof HasadWorkspace>["links"] = [
  { href: "/accounting/overview", label: "المتابعة اليومية", icon: "home" },
  { href: "/accounting/new-orders", label: "الطلبات الجديدة", icon: "receipt" },
  { href: "/accounting", label: "المبيعات والتحصيل", icon: "chart" },
  { href: "/accounting/receivables", label: "ذمم الطلبات وتسجيل الدفعات", icon: "receipt" },
  { href: "/accounting/control", label: "أرصدة المحلات وسجل الدفعات", icon: "chart" },
  { href: "/accounting/statements", label: "كشوف حسابات المحلات", icon: "receipt" },
  { href: "/accounting/shifts", label: "تسوية الورديات", icon: "receipt" },
  { href: "/accounting/audit", label: "سجل التدقيق المالي", icon: "shield" },
 ];
 if (session.user.role === "ADMIN") links.push({ href: "/admin", label: "مركز التحكم", icon: "home" });
 return <HasadWorkspace title="الحسابات والتسويات" brand="زوّادة | الحسابات" links={links}>{children}</HasadWorkspace>;
}
