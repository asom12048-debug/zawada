import pg from 'pg';

// Read-only preflight: no DDL, DML, or automatic reconciliation.
const url = process.env.ZAWADA_NULL_LOT_AUDIT_DATABASE_URL;
if (!url) throw new Error('ZAWADA_NULL_LOT_AUDIT_DATABASE_URL is required; no database was scanned');
const parsed = new URL(url);
if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) throw new Error('PostgreSQL connection URL required');
const client = new pg.Client({ connectionString: url, application_name: 'null-lot-readonly-preflight', statement_timeout: 30000, query_timeout: 35000 });
await client.connect();
try {
  await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await client.query("SET LOCAL lock_timeout = '5s'");
  const version = await client.query('SHOW server_version_num');
  const balance = await client.query(`SELECT "locationId", "productId", bucket, COUNT(*)::int AS copies, SUM(quantity)::bigint AS total_quantity, array_agg(id ORDER BY id) AS ids, array_agg(version ORDER BY id) AS versions FROM "StockBalance" WHERE "lotId" IS NULL GROUP BY "locationId", "productId", bucket HAVING COUNT(*) > 1 ORDER BY "locationId", "productId", bucket`);
  const allocation = await client.query(`SELECT "fulfillmentId", "orderItemId", "locationId", COUNT(*)::int AS copies, SUM("reservedQuantity")::bigint AS reserved_total, SUM("pickedQuantity")::bigint AS picked_total, array_agg(id ORDER BY id) AS ids FROM "FulfillmentAllocation" WHERE "lotId" IS NULL GROUP BY "fulfillmentId", "orderItemId", "locationId" HAVING COUNT(*) > 1 ORDER BY "fulfillmentId", "orderItemId", "locationId"`);
  const affectedMovements = await client.query(`SELECT m."warehouseId", m."locationId", m."productId", m.bucket, m.type, m."referenceType", m."referenceId", COUNT(*)::int AS entries, SUM(m.quantity)::bigint AS signed_quantity FROM "StockMovement" m WHERE m."lotId" IS NULL AND EXISTS (SELECT 1 FROM "StockBalance" b WHERE b."lotId" IS NULL AND b."locationId"=m."locationId" AND b."productId"=m."productId" AND b.bucket=m.bucket GROUP BY b."locationId",b."productId",b.bucket HAVING COUNT(*) > 1) GROUP BY m."warehouseId",m."locationId",m."productId",m.bucket,m.type,m."referenceType",m."referenceId" ORDER BY m."locationId",m."productId",m.bucket`);
  await client.query('COMMIT');
  const postgresVersionNum = Number(version.rows[0].server_version_num);
  const preflightPassed = postgresVersionNum >= 150000 && balance.rows.length === 0 && allocation.rows.length === 0;
  // Never log customer/order/warehouse IDs to shared CI output by default.
  const summary = {
    postgresVersionNum,
    balanceDuplicateGroups: balance.rows.length,
    allocationDuplicateGroups: allocation.rows.length,
    affectedMovementGroups: affectedMovements.rows.length,
    preflightPassed,
    productionMigrationApproved: false,
    note: 'Read-only snapshot only; does not certify ledger reconciliation, migration locking or production approval',
  };
  console.log(JSON.stringify(process.env.NULL_LOT_AUDIT_INCLUDE_IDENTIFIERS === 'true'
    ? { ...summary, balanceDuplicates: balance.rows, allocationDuplicates: allocation.rows, movementsForDuplicateBalances: affectedMovements.rows }
    : summary, null, 2));
  if (!preflightPassed) process.exitCode = 2;
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  throw error;
} finally { await client.end(); }
