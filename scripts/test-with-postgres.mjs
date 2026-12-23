import 'dotenv/config';
import { Client } from 'pg';
import { run } from './run-command.mjs';

const raw = process.env.DATABASE_URL;
if (!raw) throw new Error('DATABASE_URL must point to a dedicated local _test database');
const url = new URL(raw);
const db = decodeURIComponent(url.pathname.slice(1));
if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^[a-z0-9_]+_test$/i.test(db)) {
  throw new Error('Refusing to run tests outside a dedicated local PostgreSQL _test database');
}
const client = new Client({ connectionString: raw, connectionTimeoutMillis: 5000 });
try {
  await client.connect();
  await client.query('SELECT 1');
} finally {
  await client.end().catch(() => {});
}
run('npm', ['run', 'db:deploy']);
if (process.env.ALLOW_DEMO_SEED === 'true' && process.env.DEMO_SEED_PASSWORD) {
  run('npm', ['run', 'db:seed']);
}
run('npm', ['test'], { env: { ...process.env, RUN_DB_TESTS: 'true' } });
