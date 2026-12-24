type RuntimeDatabaseEnvironment = NodeJS.ProcessEnv;

function isAllowedLegacyLocalDatabase(raw: string, env: RuntimeDatabaseEnvironment): boolean {
  try {
    const url = new URL(raw);
    const database = decodeURIComponent(url.pathname.slice(1));
    const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    const disposable = /^[a-z0-9_]+_(?:test|demo)$/i.test(database);
    const buildDatabase = env.NEXT_PHASE === "phase-production-build" && /^[a-z0-9_]+_build$/i.test(database);
    return local && (disposable || buildDatabase || env.CI === "true");
  } catch {
    return false;
  }
}

export function runtimeDatabaseUrl(env: RuntimeDatabaseEnvironment): string | undefined {
  const productionRuntime = env.NODE_ENV === "production" && env.NEXT_PHASE !== "phase-production-build";
  if (env.ZAWADA_DATABASE_URL?.trim()) return env.ZAWADA_DATABASE_URL;

  if (productionRuntime) {
    // A legacy local database is allowed in production mode only for an explicitly
    // opted-in pre-merge smoke process, never for a deployed application runtime.
    if (env.PREMERGE_SMOKE !== "1" || !env.DATABASE_URL) return undefined;
    return isAllowedLegacyLocalDatabase(env.DATABASE_URL, env) &&
      /^[a-z0-9_]+_(?:test|demo)$/i.test(new URL(env.DATABASE_URL).pathname.slice(1))
      ? env.DATABASE_URL
      : undefined;
  }

  // Legacy aliases are retained only for disposable local development/test/build
  // databases. Never let a developer process silently reconnect to an old remote DB.
  if (!env.DATABASE_URL || !isAllowedLegacyLocalDatabase(env.DATABASE_URL, env)) return undefined;
  return env.DATABASE_URL;
}
