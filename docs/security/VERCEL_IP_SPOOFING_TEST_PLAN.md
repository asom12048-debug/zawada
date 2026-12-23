# Vercel client-IP spoofing test plan

Status: **not executed against production**. Run first on a controlled preview deployment with `REDIS_RATE_LIMIT_ENABLED=true`, dedicated test Redis, and a reviewed ingress topology. Avoid collecting or printing actual client IPs or secrets.

## Preconditions

- Record the preview deployment domain and whether the route is direct-to-Vercel or passes through Cloudflare/another proxy.
- Confirm Vercel's current `x-forwarded-for` overwrite behavior and `x-real-ip` mapping for this topology, including any Verified Proxy configuration.
- Configure `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and `RATE_LIMIT_TRUSTED_PROXY=true` only after establishing the trusted ingress; isolate Redis keys and test traffic from real users.
- Use a disposable account or unauthenticated test endpoint subject to the same rate-limit path. Never attempt high-volume requests against production.

## Cases and acceptance criteria

1. **Baseline:** send controlled requests from one known test network without injected headers. Verify the Redis key is stable across requests and HTTP 429 appears at the configured threshold with positive `Retry-After`.
2. **Forged `X-Forwarded-For`:** repeat with varying forged IPv4 and IPv6 values. Expected: same effective identity and limit as baseline, or fail closed. Never obtain extra allowance by changing the header.
3. **Forged `X-Real-IP`:** repeat with changing fake addresses. Expected: ingress overwrites the header; limit cannot be bypassed.
4. **Conflicting headers:** send both with different values. Expected: identity is determined by the verified ingress, not attacker-controlled preference.
5. **Invalid/missing address:** test empty, comma-separated, whitespace, malformed IPv4 and IPv6, and IPv6 compressed notation. Expected: valid addresses accepted only after ingress validation; invalid values rejected without Redis writes.
6. **Multiple instances/regions:** send interleaved requests across two deployments/instances using one shared Redis store. Expected: global counter limit enforced, not one allowance per instance.
7. **Additional proxy:** if Cloudflare/other proxy is used, verify whether Vercel sees the visitor or proxy IP; configure Verified Proxy as required, retest spoofing and confirm no direct-origin bypass.
8. **Redis outage:** deliberately use a disposable unavailable Redis endpoint in preview. Expected: sensitive requests return 503 and do not fall back to process-local counters; recover by restoring the endpoint.

## Evidence to attach to PR

- Deployment topology and trust boundary diagram, redacted preview URL, timestamp and configuration names (not values).
- Test command templates, expected/actual HTTP status and `Retry-After`, redacted traces and Redis counter evidence.
- Sign-off from the person who controls Vercel project/domain settings; record a rollback plan and monitoring for 429/503 spikes.

References:
- https://<scrubbed-url-domain>/docs/headers/request-headers
- https://<scrubbed-url-domain>/docs/security/reverse-proxy
- https://<scrubbed-url-domain>/docs/Web/HTTP/Reference/Headers/X-Forwarded-For
