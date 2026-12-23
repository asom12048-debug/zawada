type AuthEnvironment = Pick<NodeJS.ProcessEnv, "AUTH_SECRET" | "NEXTAUTH_SECRET">;

/** Match the existing NextAuth and middleware secret fallback without exposing secrets. */
export function assertAuthSecretConfigured(env: AuthEnvironment): void {
  if (!env.NEXTAUTH_SECRET?.trim() && !env.AUTH_SECRET?.trim()) {
    throw new Error("Authentication configuration error: set AUTH_SECRET (or NEXTAUTH_SECRET) in the server runtime environment.");
  }
}
