// Provider-neutral Redis-compatible REST adapter for distributed fixed-window limits.
// No vendor endpoint or account is bundled; production must inject a newly provisioned endpoint.
export const LIMIT_SCRIPT = `local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
return {count, ttl}`;

export async function checkDistributedRateLimit({ url, token, identity, scope, limit, windowMs = 60000, fetcher = fetch }) {
  if (!url || !token || !identity || !/^[a-z0-9_-]+$/.test(scope) || !Number.isInteger(limit) || limit < 1 || !Number.isInteger(windowMs) || windowMs < 1) {
    throw new Error('Distributed rate limiter is not configured');
  }
  const endpoint = new URL(url);
  if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname))) {
    throw new Error('Distributed rate-limit endpoint must use HTTPS');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const key = `zawada:limit:${scope}:${hash}`;
  const response = await fetcher(endpoint.toString(), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(['EVAL', LIMIT_SCRIPT, '1', key, String(windowMs)]),
    cache: 'no-store',
    signal: AbortSignal.timeout(2500),
  });
  if (!response.ok) throw new Error('Distributed rate limiter unavailable');
  const body = await response.json();
  if (body.error || !Array.isArray(body.result) || body.result.length !== 2) throw new Error('Invalid distributed rate-limit response');
  const [count, ttl] = body.result.map(Number);
  if (!Number.isInteger(count) || count < 1 || !Number.isFinite(ttl) || ttl < 0) throw new Error('Invalid distributed rate-limit counter');
  return { allowed: count <= limit, retryAfter: Math.max(1, Math.ceil(ttl / 1000)), count };
}
