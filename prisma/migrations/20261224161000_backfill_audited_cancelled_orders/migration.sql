-- Backfill only rows whose immutable correction payload matches the exact
-- legacy cancellation shape. Unproven POSTPONED_CLOSED rows remain unchanged.
UPDATE "Order" AS order_record
SET "status" = 'CANCELLED'
WHERE order_record."status" = 'POSTPONED_CLOSED'
  AND EXISTS (
    SELECT 1
    FROM "AdminOrderCorrection" AS correction
    WHERE correction."orderId" = order_record."id"
      AND correction."before"->>'status' = 'PENDING_PROCUREMENT'
      AND correction."after"->>'status' = 'POSTPONED_CLOSED'
      AND correction."after" ? 'refundedCashback'
  );
