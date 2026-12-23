import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { describe, expect, it } from 'vitest';

const url = process.env.NULL_LOT_TEST_DATABASE_URL;
const suite = process.env.RUN_NULL_LOT_PG_TESTS === 'true' && url ? describe : describe.skip;
suite('NULLS NOT DISTINCT duplicate and concurrent insertion regression', () => {
  it('allows only one concurrent insert per NULL-lot identity across all three tables', async () => {
    const parsed = new URL(url!);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || !/^\/[a-z0-9_]+_test$/i.test(parsed.pathname)) throw new Error('dedicated local _test database required');
    const pool = new pg.Pool({ connectionString: url, max: 3 });
    const schema = `null_lot_${randomUUID().replaceAll('-', '')}`;
    const setup = await pool.connect();
    try {
      const version = await setup.query('SHOW server_version_num');
      if (Number(version.rows[0].server_version_num) < 150000) throw new Error('PostgreSQL 15+ required');
      await setup.query(`CREATE SCHEMA "${schema}"`);
      await setup.query(`CREATE TABLE "${schema}".balance (id text PRIMARY KEY, location_id text NOT NULL, product_id text NOT NULL, lot_id text, bucket text NOT NULL, UNIQUE NULLS NOT DISTINCT (location_id,product_id,lot_id,bucket))`);
      await setup.query(`CREATE TABLE "${schema}".allocation (id text PRIMARY KEY, fulfillment_id text NOT NULL, order_item_id text NOT NULL, location_id text NOT NULL, lot_id text, UNIQUE NULLS NOT DISTINCT (fulfillment_id,order_item_id,location_id,lot_id))`);
      await setup.query(`CREATE TABLE "${schema}".cycle_count_line (id text PRIMARY KEY, cycle_count_id text NOT NULL, location_id text NOT NULL, product_id text NOT NULL, lot_id text, UNIQUE NULLS NOT DISTINCT (cycle_count_id,location_id,product_id,lot_id))`);
      for (const [table, columns, values] of [
        ['balance', '(id,location_id,product_id,lot_id,bucket)', "('a','l','p',NULL,'AVAILABLE')"],
        ['allocation', '(id,fulfillment_id,order_item_id,location_id,lot_id)', "('a','f','o','l',NULL)"],
        ['cycle_count_line', '(id,cycle_count_id,location_id,product_id,lot_id)', "('a','cc','l','p',NULL)"],
      ]) {
        const c1 = await pool.connect();
        const c2 = await pool.connect();
        try {
          const insert = (client: pg.PoolClient, id: string) => client.query(`INSERT INTO "${schema}".${table} ${columns} VALUES ${values.replace("'a'", `'${id}'`)}`);
          const outcomes = await Promise.allSettled([insert(c1, 'b'), insert(c2, 'c')]);
          expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
          const rejected = outcomes.filter(result => result.status === 'rejected');
          expect(rejected).toHaveLength(1);
          expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ code: '23505' });
          expect(Number((await setup.query(`SELECT count(*) AS n FROM "${schema}".${table}`)).rows[0].n)).toBe(1);
        } finally { c1.release(); c2.release(); }
      }
    } finally {
      await setup.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
      setup.release();
      await pool.end();
    }
  }, 30000);
});
