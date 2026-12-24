import type { PrismaClient } from "@/generated/prisma/client";

/**
 * Revocation marker mixed into a staff member's session stamp: the id of their latest DISABLE
 * audit row. Sessions issued before a disable stay invalid after the account is re-enabled.
 * Accounts that were never disabled return "" so their existing sessions are unaffected.
 */
export async function sessionEpoch(db: Pick<PrismaClient, "staffStatusAudit">, userId: string, role: string) {
  if (role !== "ACCOUNTANT" && role !== "DRIVER") return "";
  const latest = await db.staffStatusAudit.findFirst({ where: { targetUserId: userId, action: "DISABLE" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } });
  return latest?.id ?? "";
}
