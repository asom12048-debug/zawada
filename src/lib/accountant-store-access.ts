import { HttpError, requireRole } from "@/lib/authorize";
import { prisma } from "@/lib/prisma";

/**
 * ACCOUNTANT is fail-closed for retailer data: only explicitly assigned stores
 * are visible. ADMIN retains organization-wide access.
 */
export async function accountantStoreScope() {
  const session = await requireRole(["ADMIN", "ACCOUNTANT"]);
  const isAdmin = session.user.role === "ADMIN";
  if (isAdmin) {
    return { actorId: session.user.id, isAdmin: true, retailerStoreIds: [] as string[] };
  }
  const assignments = await prisma.accountantStoreAccess.findMany({
    where: { accountantId: session.user.id },
    select: { retailerStoreId: true },
    orderBy: { retailerStoreId: "asc" },
  });
  return {
    actorId: session.user.id,
    isAdmin: false,
    retailerStoreIds: assignments.map(row => row.retailerStoreId),
  };
}

export function assertStoreInAccountantScope(
  scope: { isAdmin: boolean; retailerStoreIds: readonly string[] },
  retailerStoreId: string,
) {
  if (!scope.isAdmin && !scope.retailerStoreIds.includes(retailerStoreId)) {
    throw new HttpError(403, "STORE_ACCESS_DENIED");
  }
}
