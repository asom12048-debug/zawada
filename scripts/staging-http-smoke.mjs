#!/usr/bin/env node
// Read-only staging checks. Never send credentials, mutate data, or print cookies.
const raw = process.env.STAGING_URL;
if (!raw) { console.error('STAGING_URL is required; no requests sent.'); process.exit(2); }
let base;
try { base = new URL(raw); } catch { console.error('Invalid STAGING_URL'); process.exit(2); }
if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || base.pathname !== '/' || !base.hostname || ['localhost', '127.0.0.1'].includes(base.hostname)) {
  console.error('Use an HTTPS staging origin without credentials, path or query.'); process.exit(2);
}
if (process.env.PRODUCTION_URL) {
  try { if (new URL(process.env.PRODUCTION_URL).origin === base.origin) { console.error('Refusing to test production origin'); process.exit(2); } }
  catch { console.error('Invalid PRODUCTION_URL'); process.exit(2); }
}
const cases = [
  { path: '/api/health?mode=live', statuses: [200], label: 'liveness' },
  { path: '/api/health', statuses: [200], label: 'readiness' },
  { path: '/api/admin/products', statuses: [401], label: 'anonymous admin API' },
  { path: '/api/accountant/sales-export', statuses: [401], label: 'anonymous accounting API' },
  { path: '/api/driver/confirm-delivery', statuses: [401], label: 'anonymous driver API' },
  { path: '/api/retailer/insights', statuses: [401], label: 'anonymous retailer API' },
  { path: '/api/internal/session-state', statuses: [401], label: 'anonymous session verifier' },
  { path: '/login', statuses: [200], label: 'public login page' },
];
let failures = 0;
for (const test of cases) {
  const start = performance.now();
  try {
    const response = await fetch(new URL(test.path, base), { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const elapsed = Math.round(performance.now() - start);
    const ok = test.statuses.includes(response.status);
    const location = response.headers.get('location');
    const safeRedirect = !location || new URL(location, base).origin === base.origin;
    const pass = ok && safeRedirect;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${test.label}: HTTP ${response.status}, ${elapsed}ms`);
    if (!pass) failures++;
    await response.body?.cancel();
  } catch (error) {
    console.log(`FAIL ${test.label}: ${error instanceof Error ? error.name : 'request error'}`);
    failures++;
  }
}
console.log(`${cases.length - failures}/${cases.length} staging HTTP checks passed`);
if (failures) process.exitCode = 1;
