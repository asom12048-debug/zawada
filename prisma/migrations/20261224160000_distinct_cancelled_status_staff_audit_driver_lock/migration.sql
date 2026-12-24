ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

CREATE TYPE "StaffStatusAuditAction" AS ENUM ('DISABLE', 'REACTIVATE');

ALTER TABLE "User"
  ADD COLUMN "driverAssignmentVersion" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "StaffStatusAudit" (
  "id" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "targetUserId" TEXT NOT NULL,
  "action" "StaffStatusAuditAction" NOT NULL,
  "previousDisabledAt" TIMESTAMP(3),
  "resultingDisabledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StaffStatusAudit_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StaffStatusAudit_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "StaffStatusAudit_targetUserId_fkey"
    FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "StaffStatusAudit_actorId_createdAt_idx"
  ON "StaffStatusAudit"("actorId", "createdAt");
CREATE INDEX "StaffStatusAudit_targetUserId_createdAt_idx"
  ON "StaffStatusAudit"("targetUserId", "createdAt");

CREATE FUNCTION "reject_staff_status_audit_mutation"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'StaffStatusAudit is append-only'
    USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER "StaffStatusAudit_no_update_or_delete"
  BEFORE UPDATE OR DELETE ON "StaffStatusAudit"
  FOR EACH ROW EXECUTE FUNCTION "reject_staff_status_audit_mutation"();

CREATE TRIGGER "StaffStatusAudit_no_truncate"
  BEFORE TRUNCATE ON "StaffStatusAudit"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_staff_status_audit_mutation"();
