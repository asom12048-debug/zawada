import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ check: vi.fn(), getToken: vi.fn() }));
vi.mock('@/lib/distributed-rate-limit.mjs', () => ({ checkDistributedRateLimit: mocks.check }));
vi.mock('next-auth/jwt', () => ({ getToken: mocks.getToken }));
import middleware from '../src/middleware';

const saved = {
  enabled: process.env.DISTRIBUTED_RATE_LIMIT_ENABLED,
  trusted: process.env.RATE_LIMIT_TRUSTED_PROXY,
  url: process.env.DISTRIBUTED_RATE_LIMIT_REST_URL,
  token: process.env.DISTRIBUTED_RATE_LIMIT_REST_TOKEN,
};
function request(path = '/api/auth/signin', ip: string | null = '203.0.113.9', spoofed?: string, method = 'POST') {
  const headers = new Headers();
  if (ip !== null) headers.set('x-real-ip', ip);
  if (spoofed) headers.set('x-forwarded-for', spoofed);
  const url = new URL(path, ['https:', '', 'example.test'].join('/'));
  return new NextRequest(url, { method, headers });
}

describe('provider-neutral rate-limit middleware enforcement', () => {
  beforeEach(() => {
    process.env.DISTRIBUTED_RATE_LIMIT_ENABLED = 'true';
    process.env.RATE_LIMIT_TRUSTED_PROXY = 'true';
    process.env.DISTRIBUTED_RATE_LIMIT_REST_URL = ['https:', '', 'example.test'].join('/');
    process.env.DISTRIBUTED_RATE_LIMIT_REST_TOKEN = 'test-only';
    mocks.check.mockReset();
    mocks.getToken.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    for (const [key, value] of Object.entries({
      DISTRIBUTED_RATE_LIMIT_ENABLED: saved.enabled,
      RATE_LIMIT_TRUSTED_PROXY: saved.trusted,
      DISTRIBUTED_RATE_LIMIT_REST_URL: saved.url,
      DISTRIBUTED_RATE_LIMIT_REST_TOKEN: saved.token,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('returns 429 and Retry-After when the shared counter denies', async () => {
    mocks.check.mockResolvedValueOnce({ allowed: false, retryAfter: 42, count: 21 });
    const response = await middleware(request());
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('42');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.check).toHaveBeenCalledWith(expect.objectContaining({ identity: '203.0.113.9', scope: 'auth', limit: 20 }));
  });

  it('applies the shared limiter to Next.js Server Action POSTs on page routes', async () => {
    mocks.check.mockResolvedValueOnce({ allowed: false, retryAfter: 17, count: 121 });
    const response = await middleware(request('/admin/inventory'));
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('17');
    expect(mocks.check).toHaveBeenCalledWith(expect.objectContaining({ identity: '203.0.113.9', scope: 'mutation', limit: 120 }));
    expect(mocks.getToken).not.toHaveBeenCalled();
  });

  it('does not rate-limit safe GET requests to page routes', async () => {
    const response = await middleware(request('/admin/inventory', '203.0.113.9', undefined, 'GET'));
    expect(mocks.check).not.toHaveBeenCalled();
    expect(response.status).toBe(307);
  });

  it('fails closed with 503 if the configured provider is unavailable', async () => {
    mocks.check.mockRejectedValueOnce(new Error('redis down'));
    const response = await middleware(request());
    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('5');
  });

  it('fails closed in production when shared rate limiting is not enabled', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    process.env.DISTRIBUTED_RATE_LIMIT_ENABLED = 'false';
    const response = await middleware(request());
    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('5');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it.each([null, '203.0.113.9, 198.51.100.2', 'not-an-ip', '999.1.1.1', '01.2.3.4', '1:2:3:4:5:6:7', '1::2::3', 'fe80::1%eth0'])('rejects absent or malformed trusted IP: %s', async ip => {
    const response = await middleware(request('/api/auth/signin', ip));
    expect(response.status).toBe(503);
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it('accepts compressed IPv6 from a configured trusted ingress', async () => {
    mocks.check.mockResolvedValueOnce({ allowed: false, retryAfter: 4, count: 21 });
    const response = await middleware(request('/api/auth/signin', '2001:db8::1'));
    expect(response.status).toBe(429);
    expect(mocks.check).toHaveBeenCalledWith(expect.objectContaining({ identity: '2001:db8::1' }));
  });

  it('refuses enforcement without a configured trusted proxy', async () => {
    delete process.env.RATE_LIMIT_TRUSTED_PROXY;
    const response = await middleware(request());
    expect(response.status).toBe(503);
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it('does not use an attacker-supplied forwarded-for header as the trusted client identity', async () => {
    mocks.check.mockResolvedValueOnce({ allowed: false, retryAfter: 2, count: 21 });
    const response = await middleware(request('/api/auth/signin', '203.0.113.9', '198.51.100.99'));
    expect(response.status).toBe(429);
    expect(mocks.check).toHaveBeenCalledWith(expect.objectContaining({ identity: '203.0.113.9' }));
  });

  it('allows an under-limit request to continue to the auth route', async () => {
    mocks.check.mockResolvedValueOnce({ allowed: true, retryAfter: 60, count: 1 });
    const response = await middleware(request());
    expect(response.status).toBe(200);
  });
});
