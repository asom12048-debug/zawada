type RuntimeDatabaseEnvironment = NodeJS.ProcessEnv;

export function runtimeDatabaseUrl(env: RuntimeDatabaseEnvironment): string | undefined {
  const productionRuntime = env.NODE_ENV === "production" && env.NEXT_PHASE !== "phase-production-build";
  if (!productionRuntime) return env.ZAWADA_DATABASE_URL ?? env.DATABASE_URL;
  if (env.ZAWADA_DATABASE_URL?.trim()) return env.ZAWADA_DATABASE_URL;

  // A legacy local database is allowed in production mode only for an explicitly
  // opted-in pre-merge smoke process, never for a deployed application runtime.
  if (env.PREMERGE_SMOKE !== "1" || !env.DATABASE_URL) return undefined;
  try {
    const url = new URL(env.DATABASE_URL);
    const database = decodeURIComponent(url.pathname.slice(1));
    const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    return local && /^[a-z0-9_]+_(?:test|demo)$/i.test(database) ? env.DATABASE_URL : undefined;
  } catch {
    return undefined;
  }
}
