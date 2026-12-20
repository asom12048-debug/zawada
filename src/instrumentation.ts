import { assertAuthSecretConfigured } from "./lib/auth-startup-check";

// Next.js calls register when a server instance starts. Do not require the
// secret at build time or print its value in deployment logs.
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    assertAuthSecretConfigured(process.env);
  }
}
