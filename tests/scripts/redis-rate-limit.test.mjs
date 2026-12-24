import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkDistributedRateLimit } from '../../src/lib/distributed-rate-limit.mjs';
const base = { url: 'https://redis.example.test', token: 'local-test-token', identity: 'trusted-client', scope: 'auth', limit: 2 };
test('atomic EVAL and hashed identity, boundary and retry', async () => {
  let count = 0;
  const fetcher = async (_url, options) => {
    const args = JSON.parse(options.body);
    assert.equal(args[0], 'EVAL');
    assert.equal(args[2], '1');
    assert.ok(!args[3].includes('trusted-client'));
    return { ok: true, json: async () => ({ result: [++count, 59000] }) };
  };
  assert.equal((await checkDistributedRateLimit({ ...base, fetcher })).allowed, true);
  assert.equal((await checkDistributedRateLimit({ ...base, fetcher })).allowed, true);
  const denied = await checkDistributedRateLimit({ ...base, fetcher });
  assert.equal(denied.allowed, false);
  assert.equal(denied.retryAfter, 59);
});
test('rejects missing credentials, insecure remote URL and invalid backend result', async () => {
  await assert.rejects(checkDistributedRateLimit({ ...base, token: '' }));
  await assert.rejects(checkDistributedRateLimit({ ...base, url: 'http://redis.example.test' }));
  await assert.rejects(checkDistributedRateLimit({ ...base, fetcher: async () => ({ ok: true, json: async () => ({ result: ['oops', 1] }) }) }));
  await assert.rejects(checkDistributedRateLimit({ ...base, fetcher: async () => ({ ok: false }) }));
});
