-- Enforce one logical balance/allocation/count line even when lotId is NULL.
-- The custom runner wraps each migration in a transaction; any duplicate or
-- unsupported PostgreSQL version aborts the migration without partial indexes.
DO $$
BEGIN
  IF current_setting('server_version_num')::int < 150000 THEN
    RAISE EXCEPTION 'PostgreSQL 15+ required for NULLS NOT DISTINCT';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "StockBalance"
    WHERE "lotId" IS NULL
    GROUP BY "locationId", "productId", bucket
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate NULL-lot StockBalance rows require manual reconciliation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "FulfillmentAllocation"
    WHERE "lotId" IS NULL
    GROUP BY "fulfillmentId", "orderItemId", "locationId"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate NULL-lot FulfillmentAllocation rows require manual reconciliation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "CycleCountLine"
    WHERE "lotId" IS NULL
    GROUP BY "cycleCountId", "locationId", "productId"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate NULL-lot CycleCountLine rows require manual reconciliation';
  END IF;
END $$;

CREATE UNIQUE INDEX "StockBalance_null_lot_identity_guard"
  ON "StockBalance" ("locationId", "productId", "lotId", bucket)
  NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "FulfillmentAllocation_null_lot_identity_guard"
  ON "FulfillmentAllocation" ("fulfillmentId", "orderItemId", "locationId", "lotId")
  NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "CycleCountLine_null_lot_identity_guard"
  ON "CycleCountLine" ("cycleCountId", "locationId", "productId", "lotId")
  NULLS NOT DISTINCT;
