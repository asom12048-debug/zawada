import 'dotenv/config';
import { Client } from 'pg';
import { spawnSync } from 'node:child_process';

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', env: process.env, shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
const raw = process.env.ZAWADA_DATABASE_URL;
if (!raw) {
  console.error('ZAWADA_DATABASE_URL is missing. Configure a dedicated local database first.');
  process.exit(2);
}
if (process.env.ALLOW_DEMO_SEED !== 'true' || !process.env.DEMO_SEED_PASSWORD) {
  console.error('ALLOW_DEMO_SEED=true and DEMO_SEED_PASSWORD are required for demo setup.');
  process.exit(2);
}
const url = new URL(raw);
const db = decodeURIComponent(url.pathname.slice(1));
if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^[a-z0-9_]+_(demo|test)$/i.test(db)) {
  console.error('Refusing to seed anything except a local _demo or _test database.');
  process.exit(2);
}
const client = new Client({ connectionString: raw, connectionTimeoutMillis: 5000 });
try { await client.connect(); await client.query('SELECT 1'); }
finally { await client.end().catch(() => {}); }
run('npm', ['run', 'db:deploy']);
run('npm', ['run', 'db:seed']);
console.log('Demo database ready. Start the app with: npm run dev');
