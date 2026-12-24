import type { Prisma } from "@/generated/prisma/client";

/**
 * Locks the same User row that the staff-disable endpoint locks.
 * Assignment callers must run this in their Serializable transaction and
 * bump the version before committing a new run/shift assignment.
 */
export async function lockEnabledDriver(tx: Pick<Prisma.TransactionClient, "$queryRaw">, driverId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id"
    FROM "User"
    WHERE "id" = ${driverId}
      AND "role" = 'DRIVER'
      AND "disabledAt" IS NULL
    FOR UPDATE
  `;
  return rows.length === 1;
}

export async function recordDriverAssignment(tx: Pick<Prisma.TransactionClient, "user">, driverId: string): Promise<void> {
  const updated = await tx.user.updateMany({
    where: { id: driverId, role: "DRIVER", disabledAt: null },
    data: { driverAssignmentVersion: { increment: 1 } },
  });
  if (updated.count !== 1) throw new Error("DRIVER_ASSIGNMENT_LOCK_LOST");
}
