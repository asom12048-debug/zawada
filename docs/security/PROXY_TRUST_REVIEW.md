# Proxy trust review for Redis rate limiting

Status: source-based review, not verification of live ingress. `RATE_LIMIT_TRUSTED_PROXY=true` does not authenticate `x-real-ip` by itself.

## Vercel

Vercel documents that it overwrites `x-forwarded-for` to prevent IP spoofing and that `x-real-ip` is identical to `x-forwarded-for`. For a deployment reached directly through Vercel's CDN, verify these properties using the deployed application before enabling Redis. An upstream reverse proxy can change the observed client IP; consult Verified Proxy documentation and verify the actual domain routing. Vercel Preview checks in CI do not prove production DNS or proxy topology.

## Required operational checks

1. In Vercel Project Settings > Domains, identify the production domain and its DNS/proxy route. Confirm whether Cloudflare or another CDN/proxy is in front of Vercel.
2. In Vercel Project Settings > Environment Variables, configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` as server-only secrets for the target environment. Do not use the read-only token for EVAL and do not expose values through `NEXT_PUBLIC_`.
3. Before setting `RATE_LIMIT_TRUSTED_PROXY=true`, verify that inbound forged `X-Real-IP` and `X-Forwarded-For` are overwritten by the trusted edge and cannot reach the application unchanged. Check IPv4, IPv6, multi-hop proxy and direct-origin behavior. Do not log raw IPs or secrets in test output.
4. Enable `REDIS_RATE_LIMIT_ENABLED=true` in a staging/preview environment only after the trusted-header checks and Redis tests pass. With Redis enabled, a missing verified IP or unavailable Redis returns HTTP 503, not a local fallback.
5. Observe 429 responses, `Retry-After`, 503 failures, latency and login/OTP behavior. Promote to production only after review and a documented rollback.

## Other ingress (NGINX)

Configure explicit trusted proxy CIDRs via `set_real_ip_from`, `real_ip_recursive on` when appropriate, and overwrite upstream `X-Real-IP` with the verified `$remote_addr`. Never trust arbitrary inbound forwarding headers or allow direct origin bypass.

References:
- https://<scrubbed-url-domain>/docs/headers/request-headers
- https://<scrubbed-url-domain>/docs/security/reverse-proxy
- https://<scrubbed-url-domain>/en/docs/http/ngx_http_realip_module.html
