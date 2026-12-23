-- READ-ONLY diagnostic. Safe to run against a target PostgreSQL database.
-- This script does not update, delete, insert, or create database objects.
-- It reports duplicate logical identities where lotId IS NULL.
-- Run with a role that has SELECT access to the three tables.
--
-- PostgreSQL's ordinary UNIQUE semantics allow multiple NULL values. These
-- reports identify rows that would conflict with a NULLS NOT DISTINCT index.
-- Do not merge/delete rows based on these reports without reconciling the
-- corresponding stock movements and obtaining data-owner approval.

BEGIN TRANSACTION READ ONLY;

SELECT
  current_database() AS database_name,
  current_setting('server_version') AS postgres_version,
  current_setting('transaction_read_only') AS transaction_is_read_only;

-- 1) StockBalance: logical key = locationId + productId + lotId + bucket.
-- Quantities are shown as totals for investigation only; do not auto-sum them
-- into a replacement row without reconciling StockMovement history.
SELECT
  "locationId",
  "productId",
  bucket,
  COUNT(*) AS duplicate_rows,
  ARRAY_AGG(id ORDER BY id) AS row_ids,
  SUM(quantity) AS quantity_total_for_review,
  MIN(quantity) AS minimum_row_quantity,
  MAX(quantity) AS maximum_row_quantity,
  MIN(version) AS minimum_version,
  MAX(version) AS maximum_version
FROM "StockBalance"
WHERE "lotId" IS NULL
GROUP BY "locationId", "productId", bucket
HAVING COUNT(*) > 1
ORDER BY duplicate_rows DESC, "locationId", "productId", bucket;

-- 2) FulfillmentAllocation: logical key = fulfillmentId + orderItemId
-- + locationId + lotId.
SELECT
  "fulfillmentId",
  "orderItemId",
  "locationId",
  COUNT(*) AS duplicate_rows,
  ARRAY_AGG(id ORDER BY id) AS row_ids,
  SUM("reservedQuantity") AS reserved_quantity_total,
  SUM("pickedQuantity") AS picked_quantity_total
FROM "FulfillmentAllocation"
WHERE "lotId" IS NULL
GROUP BY "fulfillmentId", "orderItemId", "locationId"
HAVING COUNT(*) > 1
ORDER BY duplicate_rows DESC, "fulfillmentId", "orderItemId", "locationId";

-- 3) CycleCountLine: logical key = cycleCountId + locationId + productId
-- + lotId. Keep each count's evidence intact during any manual reconciliation.
SELECT
  "cycleCountId",
  "locationId",
  "productId",
  COUNT(*) AS duplicate_rows,
  ARRAY_AGG(id ORDER BY id) AS row_ids,
  SUM("systemQuantity") AS system_quantity_total_for_review,
  COUNT("countedQuantity") AS rows_with_counted_quantity,
  SUM("countedQuantity") AS counted_quantity_total_for_review
FROM "CycleCountLine"
WHERE "lotId" IS NULL
GROUP BY "cycleCountId", "locationId", "productId"
HAVING COUNT(*) > 1
ORDER BY duplicate_rows DESC, "cycleCountId", "locationId", "productId";

-- The transaction is read-only; rollback explicitly closes the diagnostic
-- transaction without committing anything.
ROLLBACK;
