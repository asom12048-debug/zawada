import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));

test('NextAuth major version matches the locked root dependency', () => {
  assert.equal(lock.packages[''].dependencies['next-auth'], pkg.dependencies['next-auth']);
});

test('v4 cannot be enabled while v5-only server and middleware APIs remain', () => {
  if (!pkg.dependencies['next-auth'].startsWith('4.')) return;
  const auth = read('src/auth.ts');
  const route = read('src/app/api/auth/[...nextauth]/route.ts');
  // The application uses src/app, so src/middleware.ts is the sole active middleware.
  const middleware = read('src/middleware.ts');
  const config = read('src/auth.config.ts');
  assert.match(auth, /NextAuthOptions/);
  assert.doesNotMatch(auth, /export const\s*\{\s*handlers\s*,\s*auth\s*,\s*signIn\s*,\s*signOut\s*\}/);
  assert.match(route, /NextAuth\s*\(\s*authOptions\s*\)/);
  assert.doesNotMatch(route, /\{\s*GET\s*,\s*POST\s*\}\s*=\s*handlers/);
  assert.doesNotMatch(middleware, /NextAuth\s*\(\s*authConfig\s*\)/);
  assert.doesNotMatch(config, /NextAuthConfig/);
});
