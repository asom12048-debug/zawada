-- Preserve the original audit table and widen only its allowed outcomes.
ALTER TABLE "AdminPasswordResetAudit"
  DROP CONSTRAINT "AdminPasswordResetAudit_outcome_check";
ALTER TABLE "AdminPasswordResetAudit"
  ADD CONSTRAINT "AdminPasswordResetAudit_outcome_check"
  CHECK ("outcome" IN ('SUCCESS', 'CONFLICT', 'RATE_LIMITED', 'SELF_RESET_FORBIDDEN', 'USER_NOT_FOUND', 'ACTOR_REVOKED'));
