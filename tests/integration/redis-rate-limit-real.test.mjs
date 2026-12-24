import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { LIMIT_SCRIPT } from '../../src/lib/distributed-rate-limit.mjs';
const host = process.env.REDIS_TEST_HOST ?? '127.0.0.1';
const port = process.env.REDIS_TEST_PORT ?? '6379';
function redis(...args) {
  const result = spawnSync('redis-cli', ['-h', host, '-p', port, '--raw', ...args], { encoding: 'utf8', timeout: 5000 });
  if (result.error || result.status !== 0) throw result.error ?? new Error(result.stderr);
  return result.stdout.trim().split('\n');
}
if (process.env.RUN_REDIS_INTEGRATION === 'true') {
  test('real Redis enforces shared counters, TTL and independent keys', () => {
    assert.equal(redis('PING')[0], 'PONG');
    const key = `zawada:integration:${randomUUID()}`;
    const other = `zawada:integration:${randomUUID()}`;
    try {
      assert.equal(Number(redis('EVAL', LIMIT_SCRIPT, '1', key, '1500')[0]), 1);
      assert.equal(Number(redis('EVAL', LIMIT_SCRIPT, '1', key, '1500')[0]), 2);
      assert.equal(Number(redis('EVAL', LIMIT_SCRIPT, '1', key, '1500')[0]), 3);
      assert.equal(Number(redis('EVAL', LIMIT_SCRIPT, '1', other, '1500')[0]), 1);
      assert.ok(Number(redis('PTTL', key)[0]) > 0);
    } finally { redis('DEL', key, other); }
  });
} else test.skip('Requires RUN_REDIS_INTEGRATION=true', () => {});
