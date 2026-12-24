export function resolveMigrationDatabaseUrl(env = process.env) {
  if (env.ZAWADA_MIGRATION_DATABASE_URL?.trim()) return env.ZAWADA_MIGRATION_DATABASE_URL;
  if (env.NODE_ENV === "production") return undefined;

  // Legacy names are accepted only for a local disposable database or a CI
  // PostgreSQL service. Never fall back to a remote or production-named URL.
  const raw = env.MIGRATION_DATABASE_URL ?? env.DATABASE_URL;
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    const database = decodeURIComponent(url.pathname.slice(1));
    const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    const disposable = /^[a-z0-9_]+_(?:test|demo)$/i.test(database);
    return local && (disposable || env.CI === "true") ? raw : undefined;
  } catch {
    return undefined;
  }
}


export function resolvePrismaConfigDatabaseUrl(env = process.env) {
  const productionRuntime = env.NODE_ENV === "production" && env.NEXT_PHASE !== "phase-production-build";
  if (productionRuntime) return env.ZAWADA_MIGRATION_DATABASE_URL?.trim() || undefined;

  return env.ZAWADA_MIGRATION_DATABASE_URL?.trim()
    || env.ZAWADA_DATABASE_URL?.trim()
    || env.MIGRATION_DATABASE_URL
    || env.DATABASE_URL;
}
