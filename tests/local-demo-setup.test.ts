import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

describe('local demo setup', () => {
  it('points to an explicitly provisioned loopback database', () => {
    expect(read('.env.example')).toContain('ZAWADA_DATABASE_URL=');
    expect(read('.env.example')).toContain('ZAWADA_MIGRATION_DATABASE_URL=');
    expect(read('.env.example')).toContain('127.0.0.1:5432/zawada_demo');
    expect(read('.env.example')).not.toMatch(/^DATABASE_URL=/m);
  });

  it('keeps demo seeding explicit and loopback-only', () => {
    const seed = read('prisma/seed.ts');
    expect(seed).toContain('process.env.ALLOW_DEMO_SEED !== "true"');
    expect(seed).toContain('["localhost", "127.0.0.1", "::1"]');
    expect(seed).toContain('DEMO_SEED_PASSWORD');
  });

  it('pins pre-merge application and migration connections to the validated local test database', () => {
    const script = read('scripts/premerge-check.sh');
    expect(script).toContain('export ZAWADA_DATABASE_URL="$DATABASE_URL"');
    expect(script).toContain('export ZAWADA_MIGRATION_DATABASE_URL="$DATABASE_URL"');
  });

  it('provides a setup script without container orchestration', () => {
    const script = read('scripts/local-demo.mjs');
    expect(script).toContain('process.env.ZAWADA_DATABASE_URL');
    expect(script).toContain('new Client(');
    expect(script).toContain("['run', 'db:deploy']");
    expect(script).toContain("['run', 'db:seed']");
    expect(script).not.toContain('docker');
  });
});
