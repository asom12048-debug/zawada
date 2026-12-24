import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const root = 'prisma/migrations';
const names = readdirSync(root, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name).sort();
assert(names.length > 0, 'No migrations found');
const prefixes = new Map();
const hashes = new Map();
for (const name of names) {
  const match = /^(\d{14})_[A-Za-z0-9_-]+$/.exec(name);
  assert(match, `Invalid migration directory: ${name}`);
  const prefix = match[1];
  assert(!prefixes.has(prefix), `Duplicate migration prefix: ${prefixes.get(prefix)} and ${name}`);
  prefixes.set(prefix, name);
  const sql = readFileSync(`${root}/${name}/migration.sql`, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  assert(sql, `Empty migration: ${name}`);
  const checksum = createHash('sha256').update(sql).digest('hex');
  assert(!hashes.has(checksum), `Duplicate migration SQL: ${hashes.get(checksum)} and ${name}`);
  hashes.set(checksum, name);
}
console.log(`PASS: ${names.length} migration files have unique prefixes and contents`);
if (process.argv.includes('--inventory-only')) process.exit(0);

const { Client } = await import('pg');
const url = new URL(process.env.DATABASE_URL ?? '');
assert.equal(url.hostname, '127.0.0.1', 'Use only the dedicated local test database');
assert.equal(url.pathname, '/jit_migrations_test', 'Use only the dedicated local test database');
assert.equal(url.search, '', 'Use an unmodified local test connection URL');
const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
await client.connect();
const ledger = async () => (await client.query('SELECT "name", "appliedAt"::text AS applied_at FROM public."_AppMigration" ORDER BY "name" COLLATE "C"')).rows;
function deploy() {
  const r = spawnSync('npm', ['run', 'db:deploy'], { encoding: 'utf8', timeout: 180000 });
  process.stdout.write(r.stdout ?? '');
  process.stderr.write(r.stderr ?? '');
  if (r.error) throw r.error;
  assert.equal(r.status, 0, /42701/.test(r.stderr ?? '') ? 'PostgreSQL found a duplicate column' : 'Migration deployment failed');
  return [...r.stdout.matchAll(/^Applied migration: (.+)$/gm)].map(match => match[1].trim());
}
try {
  const empty = await client.query("SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm', 'f')");
  assert.deepEqual(empty.rows, [], 'The test database must start empty');

  // The engine, not a regex, handles quoted identifiers and CREATE/ALTER semantics.
  await client.query('CREATE TEMP TABLE migration_column_probe (item_id integer)');
  await assert.rejects(client.query('CREATE TEMP TABLE migration_duplicate_probe (item_id integer, "item_id" text)'), { code: '42701' });
  await assert.rejects(client.query('ALTER TABLE migration_column_probe ADD COLUMN item_id text'), { code: '42701' });
  await client.query('DROP TABLE migration_column_probe');

  assert.deepEqual(deploy(), names, 'Migrations did not run in the expected order');
  const before = await ledger();
  assert.deepEqual(before.map(row => row.name), names);
  const models = 'Warehouse WarehouseLocation ProductUnit InventoryLot StockBalance StockMovement PurchaseOrder PurchaseOrderItem GoodsReceipt GoodsReceiptItem CycleCount CycleCountLine OrderFulfillment FulfillmentAllocation DeliveryRun DeliveryStop DeliveryItem ReceivablePayment AccountingAudit AccountantStoreAccess'.split(' ');
  const catalog = await client.query("SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relname = ANY($1)", [models]);
  assert.deepEqual(catalog.rows.map(row => row.relname).sort(), models.sort());
  const column = await client.query("SELECT numeric_precision, numeric_scale, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'DeliveryStop' AND column_name = 'amountCollected'");
  assert.deepEqual(column.rows, [{ numeric_precision: 14, numeric_scale: 2, is_nullable: 'NO' }]);
  await client.query('SELECT "id", paid, remaining, eligible FROM public."AccountingReceivable" LIMIT 0');
  const trigger = await client.query("SELECT tgname FROM pg_trigger WHERE tgrelid = 'public.\"ReceivablePayment\"'::regclass AND tgname = 'record_receivable_payment_audit' AND tgenabled IN ('O', 'A')");
  assert.equal(trigger.rowCount, 1, 'Receivable audit trigger is missing or disabled');
  assert.deepEqual(deploy(), [], 'A migration was reapplied');
  assert.deepEqual(await ledger(), before, 'Repeated deploy changed the migration ledger');
  console.log('PASS: duplicate column probes, fresh migration replay, operations/accounting schema, and repeat deploy');
} finally {
  await client.end();
}
