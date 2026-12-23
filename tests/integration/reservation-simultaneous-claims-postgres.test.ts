import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { claimReservationIdentity, completeReservationIdentity, type ReservationIdentityTx } from '../../src/modules/inventory/infrastructure/reservation-idempotency-store';

const enabled = process.env.RUN_DB_TESTS === 'true';
function dedicatedUrl() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) throw new Error('Dedicated local PostgreSQL _test database required');
  return url.href;
}

(enabled ? describe : describe.skip)('simultaneous first-claim reservation identity', () => {
  it('never commits two owners for the same order and key', async () => {
    const pool = new pg.Pool({ connectionString: dedicatedUrl(), max: 4, connectionTimeoutMillis: 5000 });
    const schema = `claim_test_${randomUUID().replaceAll('-', '')}`;
    const identity = { orderId: 'order', warehouseId: 'warehouse', actorId: 'actor', idempotencyKey: 'key', items: [{ orderItemId: 'item', productId: 'product', quantity: 2 }] };
    const admin = await pool.connect();
    try {
      await admin.query(`CREATE SCHEMA "${schema}"`);
      await admin.query(`CREATE TABLE "${schema}"."ReservationIdempotency" ("idempotencyKey" text PRIMARY KEY, "orderId" text NOT NULL UNIQUE, "warehouseId" text NOT NULL, "actorId" text NOT NULL, "fingerprint" char(64) NOT NULL, "fulfillmentId" text UNIQUE)`);
      const attempt = async (index: number) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
          await client.query(`SET LOCAL search_path TO "${schema}"`);
          const tagged = (parts: TemplateStringsArray, values: unknown[]) => ({ text: parts.reduce((s, p, i) => s + (i ? `$${i}` : '') + p, ''), values });
          const tx: ReservationIdentityTx = {
            $executeRaw: async (parts, ...values) => (await client.query(tagged(parts, values))).rowCount ?? 0,
            $queryRaw: async <T>(parts: TemplateStringsArray, ...values: unknown[]): Promise<T> => (await client.query(tagged(parts, values))).rows as T,
          };
          const result = await claimReservationIdentity(tx, identity);
          if (result.kind === 'new') await completeReservationIdentity(tx, identity, `fulfillment-${index}`);
          await client.query('COMMIT');
          return result.kind;
        } catch (error) {
          await client.query('ROLLBACK').catch(() => {});
          throw error;
        } finally { client.release(); }
      };
      const results = await Promise.allSettled([attempt(1), attempt(2)]);
      expect(results.filter(r => r.status === 'fulfilled' && r.value === 'new')).toHaveLength(1);
      // The loser may replay after the winner commits or encounter a serialization failure.
      const rows = await admin.query(`SELECT "orderId", "idempotencyKey", "fulfillmentId" FROM "${schema}"."ReservationIdempotency"`);
      expect(rows.rows).toHaveLength(1);
      expect(rows.rows[0].fulfillmentId).toMatch(/^fulfillment-[12]$/);
    } finally {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
      admin.release();
      await pool.end();
    }
  }, 30000);
});
