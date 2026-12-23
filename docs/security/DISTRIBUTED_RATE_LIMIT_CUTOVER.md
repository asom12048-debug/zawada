# Distributed rate-limit cutover: security gate

Status: production fallback hardening implemented; distributed enforcement is still not production-ready until ingress trust and Redis are configured and verified. Follow-up to the merged seven-risk tracker, focused on the P0 in-memory limiter.

## Confirmed code behavior

- `src/middleware.ts` stores `auth` and `mutation` counters in a process-local `Map`, with a 60-second fixed window and limits of 20 and 120 respectively.
- The process-local counter is only used outside production. Production auth and mutation requests return HTTP 503 unless Redis enforcement is explicitly enabled and successfully available; there is no production Map fallback.
- In non-production, the local development counter keys on the first `x-forwarded-for` value, then `x-real-ip`, then `unknown`; this is not trusted identity and must not be used for production enforcement.
- Redis enforcement keys on a validated `x-real-ip` value only after `RATE_LIMIT_TRUSTED_PROXY=true`; middleware cannot itself establish that ingress overwrites the header.
- A request over its configured limit returns HTTP 429 and `Retry-After`.
- The limiter runs before the middleware public-path and session checks. Authentication routes are publicly accessible but still counted.

The development/test counter does **not** establish a global limit across instances, and an untrusted forwarding header must not be treated as a verified client address. Production now fails closed rather than treating a per-process counter as distributed enforcement.

## Required deployment decisions before production enablement

1. Identify the actual ingress/proxy/CDN, its trusted hop configuration, and whether it strips or overwrites inbound forwarding headers. Document IPv4, IPv6 and multi-proxy handling. Do not parse arbitrary first-hop `x-forwarded-for` as identity.
2. Configure a shared, atomic limiter backend reachable by all application instances (the current implementation uses Redis REST with an atomic script). Document credential management, TLS, availability, timeouts, and region placement. Production auth and mutation requests are unavailable until this is enabled; do not restore a process-local fallback.
3. Define endpoint classes: login/session/auth, password recovery/OTP, and authenticated mutations. Specify whether keys include a trusted IP, authenticated account, or both; never put raw tokens, cookies or passwords into keys/logs.
4. Specify fail-closed behavior for sensitive auth/OTP flows on backend outage, with `Cache-Control: no-store` and bounded `Retry-After`. Define explicit policy for other mutations, alerting, and a rollback that does not silently revert to a per-instance security limit.
5. Preserve request tracking and response-envelope conventions. Document exact 429 and backend-unavailable response shapes before cutover.

## Required automated gates

- Two independent app instances share the same counter; request N+1 is rejected regardless of instance routing.
- Simultaneous requests at the limit cannot both be accepted due to non-atomic read/modify/write.
- Window expiry, clock boundaries, restart and backend reconnect behave consistently.
- Spoofed `x-forwarded-for` and `x-real-ip` values cannot evade limits when submitted by an untrusted client; trusted proxy chains and IPv6 are covered.
- Backend unavailable: auth/OTP flows fail closed without issuing credentials; no accidental unlimited fallback.
- Auth and mutation scopes remain distinct; correct `429`, `Retry-After`, no-store, request ID and API JSON contract.
- Existing login, password reset, OTP, authorized API and Playwright/PostgreSQL suites pass; compare baseline latency and 429 rates.

## Rollout

1. Record ingress/proxy and backend choice, owner, and availability requirements.
2. Implement a provider-neutral limiter interface and integration tests using a real disposable shared backend.
3. Shadow-observe decisions without enforcing only where safe; verify no credentials or PII are logged.
4. Enable enforcement on staging behind a controlled rollout; verify outages, recovery, dashboards and alerts.
5. Approve production rollout and rollback with security/operations review. Keep existing protection active until replacement is proven, but do not claim the existing Map is distributed.

No production settings, secrets or user records are changed by this document.
