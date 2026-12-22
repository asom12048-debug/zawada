CREATE TABLE "AdminPasswordResetAudit" (
  "id" TEXT PRIMARY KEY,
  "actorId" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "AdminPasswordResetAudit_outcome_check" CHECK ("outcome" IN ('SUCCESS', 'CONFLICT'))
);
CREATE INDEX "AdminPasswordResetAudit_actor_created_idx" ON "AdminPasswordResetAudit" ("actorId", "createdAt");
CREATE INDEX "AdminPasswordResetAudit_target_created_idx" ON "AdminPasswordResetAudit" ("targetId", "createdAt");
CREATE TABLE "AdminPasswordResetLimit" (
  "scope" TEXT NOT NULL,
  "subjectId" TEXT NOT NULL,
  "windowStart" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "count" INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY ("scope", "subjectId"),
  CONSTRAINT "AdminPasswordResetLimit_count_check" CHECK ("count" BETWEEN 1 AND 1000000)
);
