import { describe, expect, it, vi } from 'vitest';
import { checkDistributedRateLimit, LIMIT_SCRIPT } from '../src/lib/distributed-rate-limit.mjs';

const endpoint = ['https:', '', 'redis.example.test'].join('/');
const insecureEndpoint = ['http:', '', 'redis.example.test'].join('/');
const config = { url: endpoint, token: 'test-token', scope: 'auth', limit: 2, windowMs: 60000 };

describe('shared provider-neutral rate limit protocol', () => {
  it('shares a counter between independent callers for the same identity', async () => {
    const counters = new Map<string, number>();
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const command = JSON.parse(String(init?.body)) as string[];
      expect(command.slice(0, 3)).toEqual(['EVAL', LIMIT_SCRIPT, '1']);
      const key = command[3];
      const count = (counters.get(key) ?? 0) + 1;
      counters.set(key, count);
      return { ok: true, json: async () => ({ result: [count, 45000] }) } as Response;
    });
    const first = await checkDistributedRateLimit({ ...config, identity: '203.0.113.1', fetcher });
    const second = await checkDistributedRateLimit({ ...config, identity: '203.0.113.1', fetcher });
    const third = await checkDistributedRateLimit({ ...config, identity: '203.0.113.1', fetcher });
    expect([first.allowed, second.allowed, third.allowed]).toEqual([true, true, false]);
    expect(third.retryAfter).toBe(45);
    expect(counters.size).toBe(1);
    expect([...counters.keys()][0]).not.toContain('203.0.113.1');
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('isolates identities and scopes in Redis keys', async () => {
    const keys: string[] = [];
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      keys.push((JSON.parse(String(init?.body)) as string[])[3]);
      return { ok: true, json: async () => ({ result: [1, 60000] }) } as Response;
    });
    await checkDistributedRateLimit({ ...config, identity: '203.0.113.1', fetcher });
    await checkDistributedRateLimit({ ...config, identity: '203.0.113.2', fetcher });
    await checkDistributedRateLimit({ ...config, identity: '203.0.113.1', scope: 'mutation', fetcher });
    expect(new Set(keys).size).toBe(3);
  });

  it.each([
    { ok: false, json: async () => ({}) },
    { ok: true, json: async () => ({ error: 'backend unavailable' }) },
    { ok: true, json: async () => ({ result: ['NaN', 1000] }) },
    { ok: true, json: async () => ({ result: [1, -1] }) },
  ])('rejects invalid or unavailable backend responses', async response => {
    await expect(checkDistributedRateLimit({ ...config, identity: '203.0.113.1', fetcher: async () => response as Response })).rejects.toThrow();
  });

  it('rejects non-TLS remote Redis URLs before any network call', async () => {
    const fetcher = vi.fn();
    await expect(checkDistributedRateLimit({ ...config, url: insecureEndpoint, identity: '203.0.113.1', fetcher })).rejects.toThrow(/HTTPS/);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
