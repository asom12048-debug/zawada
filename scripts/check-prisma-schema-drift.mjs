import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

// These tables and their outgoing foreign keys are owned by SQL migrations,
// not by the Prisma client schema. _AppMigration is the custom deploy ledger.
// A missing expected difference is also a failure: do not silently expand or
// shrink this inventory. This check never runs SQL produced by Prisma.
const sqlOwned = {
  AccountingAudit: ['actorId'],
  AdminOrderCorrection: ['actorId', 'orderId'],
  AdminPasswordResetAudit: [],
  AdminPasswordResetLimit: [],
  CatalogGalleryImage: ['productId'],
  HasadCampaign: [],
  HasadFavorite: ['ownerId', 'productId'],
  HasadOrderRead: ['orderId', 'ownerId'],
  OrderItemPrintSnapshot: ['orderItemId'],
  OrderShopDestination: ['orderId'],
  PasswordReset: ['userId'],
  PasswordResetBudget: [],
  ReceivablePayment: ['orderId', 'recordedById'],
  ReservationIdempotency: [],
  RetailerPhoneAccount: ['userId'],
  RetailerRewardUnlock: ['retailerId'],
  RetailerRewardUnlockLog: ['retailerId'],
  RetailerSmsChallenge: [],
  RetailerSmsLimit: [],
  ShopFieldAgent: ['grantedBy', 'userId'],
  ShopFieldEnrollment: ['agentId', 'approvedBy', 'paidBy', 'storeId'],
  StorefrontBrandMedia: [],
  StorefrontProduct: ['productId'],
  StorefrontSettings: [],
  _AppMigration: [],
};

const expected = [
  '[-] Removed tables',
  ...Object.keys(sqlOwned).map(table => `- ${table}`),
  ...Object.entries(sqlOwned).flatMap(([table, columns]) => columns.length ? [
    '[*] Changed the `' + table + '` table',
    ...columns.map(column => `[-] Removed foreign key on columns (${column})`),
  ] : []),
];

const normalize = output => output
  .split(/\r?\n/)
  .map(line => line.trim())
  .filter(Boolean)
  .sort((left, right) => left.localeCompare(right, 'en'));

function assertExpectedDiff(status, output) {
  assert.equal(status, 2, 'Expected Prisma to report the known SQL-owned table differences (exit 2)');
  assert.deepEqual(
    normalize(output),
    normalize(expected.join('\n')),
    'Unexpected schema diff or changed SQL-owned table inventory. Review the migration and the Prisma schema; do not apply this diff.',
  );
}

if (process.argv.includes('--self-test')) {
  const report = expected.join('\n');
  assertExpectedDiff(2, '\r\n' + [...expected].reverse().map(line => '  ' + line).join('\r\n') + '\r\n');
  assert.throws(() => assertExpectedDiff(2, report + '\n[*] Changed the `Product` table\n  [-] Removed column `sku`'));
  assert.throws(() => assertExpectedDiff(2, report.replace('- AccountingAudit\n', '')));
  assert.throws(() => assertExpectedDiff(2, report.replace('- AdminPasswordResetAudit\n', '')));
  assert.throws(() => assertExpectedDiff(2, report.replace('- AdminPasswordResetLimit\n', '')));
  assert.throws(() => assertExpectedDiff(2, report.replace('- ReservationIdempotency\n', '')));
  assert.throws(() => assertExpectedDiff(2, report.replace('[-] Removed foreign key on columns (actorId)\n', '')));
  assert.throws(() => assertExpectedDiff(1, report));
  assert.throws(() => assertExpectedDiff(0, ''));
  console.log('PASS: drift gate accepts the exact expected report regardless of CLI ordering and rejects CLI failures');
} else {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert(url.protocol === 'postgresql:' && url.hostname === '127.0.0.1' && url.pathname === '/jit_migrations_test' && !url.search && !url.hash,
    'Run only against the dedicated local migration test database');
  const diff = spawnSync('npx', ['--no-install', 'prisma', 'migrate', 'diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--exit-code'], {
    encoding: 'utf8', timeout: 120_000, env: { ...process.env, NO_COLOR: '1' },
  });
  process.stdout.write(diff.stdout ?? '');
  process.stderr.write(diff.stderr ?? '');
  if (diff.error) throw diff.error;
  assertExpectedDiff(diff.status, diff.stdout ?? '');
  console.log('PASS: no schema differences beyond the reviewed SQL-owned table inventory');
}
