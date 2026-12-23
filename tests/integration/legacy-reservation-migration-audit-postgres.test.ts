import pg from 'pg';
import { describe, expect, it } from 'vitest';

const enabled = process.env.RUN_IDEMPOTENT_RESERVATION_DB_TESTS === 'true';
function dedicatedUrl(): string {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error('Dedicated local PostgreSQL _test database required');
  }
  return url.href;
}

(enabled ? describe : describe.skip)('legacy reservation cutover audit (read-only PostgreSQL)', () => {
  it('requires the identity migration and reports legacy rows without inventing replay keys', async () => {
    const pool = new pg.Pool({ connectionString: dedicatedUrl(), max: 2 });
    const client = await pool.connect();
    try {
      await client.query('BEGIN TRANSACTION READ ONLY');
      const schema = await client.query<{ present: string | null }>(`SELECT to_regclass('"ReservationIdempotency"')::text AS present`);
      expect(schema.rows[0]?.present, 'ReservationIdempotency migration is missing').not.toBeNull();
      const columns = await client.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'ReservationIdempotency'`);
      expect(new Set(columns.rows.map(row => row.column_name))).toEqual(expect.objectContaining ? expect.any(Set) : new Set());
      for (const column of ['idempotencyKey', 'orderId', 'warehouseId', 'actorId', 'fingerprint', 'fulfillmentId']) {
        expect(columns.rows.some(row => row.column_name === column), `Missing identity column: ${column}`).toBe(true);
      }
      const audit = await client.query<{ legacy_count: string; orphan_count: string; mismatch_count: string }>(`
        SELECT
          (SELECT count(*) FROM "OrderFulfillment" f LEFT JOIN "ReservationIdempotency" r ON r."orderId" = f."orderId" WHERE r."orderId" IS NULL)::text AS legacy_count,
          (SELECT count(*) FROM "ReservationIdempotency" r LEFT JOIN "OrderFulfillment" f ON f.id = r."fulfillmentId" WHERE r."fulfillmentId" IS NULL OR f.id IS NULL)::text AS orphan_count,
          (SELECT count(*) FROM "ReservationIdempotency" r JOIN "OrderFulfillment" f ON f.id = r."fulfillmentId" WHERE r."orderId" <> f."orderId" OR r."warehouseId" <> f."warehouseId")::text AS mismatch_count
      `);
      const counts = audit.rows[0];
      expect(Number(counts.legacy_count), 'Legacy fulfillments need manual identity reconciliation before cutover').toBe(0);
      expect(Number(counts.orphan_count), 'Incomplete/orphan reservation identity').toBe(0);
      expect(Number(counts.mismatch_count), 'Identity points to a different order/warehouse').toBe(0);
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
      await pool.end();
    }
  }, 30000);
});
