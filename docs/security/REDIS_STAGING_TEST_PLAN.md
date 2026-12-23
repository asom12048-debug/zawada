# Redis distributed rate limiting: staging validation

Status: **NOT EXECUTED against real staging**. This runbook is a prerequisite, not evidence of a passing integration test. Never use production Redis, credentials, or user records.

## Prerequisites and isolation

- Use a disposable staging Redis REST endpoint with HTTPS and a staging-only scoped token, stored in the staging secret manager. Do not commit values or print tokens in logs.
- Route two independently running staging application instances to the same Redis backend. Use a dedicated key namespace or disposable database with a documented cleanup owner. Never flush a shared or production database.
- Identify the actual staging ingress, confirm that it strips client-supplied `x-real-ip` and `x-forwarded-for`, and sets a validated `x-real-ip` itself. Check IPv4, IPv6 and multi-hop behavior before enabling `RATE_LIMIT_TRUSTED_PROXY=true`.
- Configure the staging-only Redis URL/token and explicitly enable distributed enforcement only after ingress trust is established. Keep production unchanged.
- Record commit SHA, instance identifiers, ingress configuration review, backend region, timeouts, responsible operator, and UTC start/end time. Redact credentials and IP addresses in shared evidence.

## Validation matrix (record pass/fail and sanitized evidence for each)

1. **Shared counter:** alternate requests from one controlled identity between instances A and B. For auth (20 per 60 seconds), the 21st request must return 429 independent of routing. Repeat for mutation (120 per 60 seconds), where the 121st must return 429. Verify `Retry-After` and response contract.
2. **Atomicity:** issue concurrent requests across both instances at the remaining quota boundary. No more than the allowed total may succeed. Repeat after app restart and Redis reconnect.
3. **Scope isolation:** auth and mutation counters must not consume one another's quota. Distinct trusted identities must have distinct counters; raw IPs/tokens must not appear in Redis key names or logs.
4. **Window:** verify expiry and a new window, including boundary behavior and consistent TTL/`Retry-After`.
5. **Redis outage:** in isolated staging, make Redis unreachable or return an error/timeout, without modifying production. Auth and protected mutation paths must fail closed with 503, not fall back to process-local counters. Confirm recovery after connectivity returns and no credentials are issued during outage.
6. **Ingress spoofing:** send conflicting client-controlled forwarding headers through the actual ingress. Confirm the verified client identity is unchanged and quota cannot be evaded. Test IPv4, IPv6 and proxy chains.
7. **Observability:** check request ID, no-store response headers, alerting, 429/503 metrics and latency against baseline. Do not expose Redis credentials, raw client identifiers, or user records.
8. **Regression:** run TypeScript, ESLint, Vitest/coverage and existing login, recovery, OTP, Playwright and PostgreSQL suites; attach GitHub Actions run IDs and results.

## Evidence and go/no-go

For each case capture: case number, expected/observed status and headers, sanitized request/response sample, instance A/B, timestamp, result, incident link if failed, and reviewer. Mark unexecuted cases **BLOCKED**, never PASS. Stop rollout on a missing trusted-ingress guarantee, an unexpected accepted request beyond the limit, or any fail-open behavior. Production activation remains blocked until all cases pass and security/operations approve rollout and rollback.

## Current evidence

- PR #150 has mocked Redis regression tests; this does not demonstrate a live shared staging backend.
- No real staging endpoint, instance access, or staging secret was available to this change. All live cases above remain **BLOCKED / NOT RUN**.
