# Trusted ingress review for distributed rate limiting

Status: source-based security requirements, **not verification of live ingress**.

## Trust boundary

The application reads `x-real-ip` for Redis rate-limit identity only when `RATE_LIMIT_TRUSTED_PROXY=true`. This flag does not authenticate a header. The network ingress must strip all client-supplied forwarding headers and overwrite the value from a verified client address. If an upstream proxy/CDN exists, configure explicit trusted hops and prevent direct-origin access.

## Required deployment checks

1. Map production DNS, load balancer, CDN, reverse proxies, and any alternate origin routes.
2. Configure a TLS reverse proxy and restrict its upstream to trusted traffic. For NGINX, explicitly configure trusted CIDRs using `set_real_ip_from`, use `real_ip_recursive` only with a reviewed chain, and set upstream `X-Real-IP` from the verified address.
3. In isolated staging, send forged `X-Real-IP` and `X-Forwarded-For` values including IPv4, IPv6, malformed addresses, conflicting headers and multiple hops. Verify that identity cannot be manipulated by the client.
4. Validate Redis REST EVAL connectivity, TLS, timeout, availability, credential rotation and environment isolation. Use server-only secrets.
5. With Redis enabled, verify HTTP 429, `Retry-After`, 503 fail-closed behavior, latency, alerts, and a safe rollback. Test across independent app instances.
6. Obtain security and operations sign-off before production enforcement.

Do not treat passing unit tests as evidence that the live proxy trust boundary is secure.
