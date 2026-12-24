type AuthEnvironment = Pick<NodeJS.ProcessEnv, "AUTH_SECRET">;

/** Require the new application-owned secret; the legacy NEXTAUTH_SECRET alias is ignored. */
export function assertAuthSecretConfigured(env: AuthEnvironment): void {
  if (!env.AUTH_SECRET?.trim()) {
    throw new Error("Authentication configuration error: set a new AUTH_SECRET in the server runtime environment.");
  }
}
