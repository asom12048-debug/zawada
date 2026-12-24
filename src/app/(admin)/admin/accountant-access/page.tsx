import { requireRole } from "@/lib/authorize";
import { AdminAccountantStoreAccess } from "@/components/admin-accountant-store-access";

export const dynamic = "force-dynamic";

export default async function AccountantStoreAccessPage() {
  await requireRole(["ADMIN"]);
  return <AdminAccountantStoreAccess />;
}
