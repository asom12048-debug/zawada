const required = ["DATABASE_URL", "AUTH_SECRET", "AUTH_TRUST_HOST"];
const errors = [];

for (const name of required) {
  const value = process.env[name];
  if (!value?.trim()) errors.push(`${name} is required`);
}

const secret = process.env.AUTH_SECRET ?? "";
if (secret.length < 32) errors.push("AUTH_SECRET must contain at least 32 characters");
if (/change|replace|example|local|test|ci-only|docker-build/i.test(secret)) errors.push("AUTH_SECRET appears to be a placeholder");
if (process.env.AUTH_TRUST_HOST !== "true") errors.push("AUTH_TRUST_HOST must be true in production");
for (const name of ["PLAYWRIGHT_E2E", "RUN_DB_E2E", "ZAWADA_E2E_DESTRUCTIVE", "ALLOW_DEMO_SEED"]) {
  if (["1", "true"].includes((process.env[name] ?? "").toLowerCase())) {
    errors.push(`${name} must not be enabled in production`);
  }
}

const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const allowInsecure = process.env.ALLOW_INSECURE_DATABASE === "true";
const ciInsecureAllowed = allowInsecure && process.env.CI === "true";
if (allowInsecure && !ciInsecureAllowed) errors.push("ALLOW_INSECURE_DATABASE is restricted to CI");

function validateDatabaseUrl(name, rawUrl, { runtime = false } = {}) {
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    if (!["postgres:", "postgresql:"].includes(url.protocol)) errors.push(`${name} must use PostgreSQL`);
    if (!url.username || !url.password) errors.push(`${name} must include explicit credentials supplied by the secret manager`);
    if (runtime && ["postgres", "root", "admin"].includes(url.username.toLowerCase())) errors.push("DATABASE_URL must not use a superuser-style application account");
    const sslMode = url.searchParams.get("sslmode");
    const insecureForThisUrl = ciInsecureAllowed && localHosts.has(url.hostname);
    if (!insecureForThisUrl && !["require", "verify-ca", "verify-full"].includes(sslMode ?? "")) {
      errors.push(`${name} must require TLS using sslmode=require, verify-ca, or verify-full`);
    }
    if (ciInsecureAllowed && !localHosts.has(url.hostname)) errors.push("ALLOW_INSECURE_DATABASE may only target local disposable PostgreSQL");
    return url;
  } catch {
    errors.push(`${name} is not a valid URL`);
    return null;
  }
}

const runtimeUrl = validateDatabaseUrl("DATABASE_URL", process.env.DATABASE_URL, { runtime: true });
const migrationUrl = validateDatabaseUrl("MIGRATION_DATABASE_URL", process.env.MIGRATION_DATABASE_URL);
if (runtimeUrl && migrationUrl && runtimeUrl.username === migrationUrl.username) {
  errors.push("DATABASE_URL and MIGRATION_DATABASE_URL must use different database roles");
}

// Production middleware fails closed for authentication and API mutations unless
// a shared Redis limiter is enabled behind an explicitly trusted ingress.
if (process.env.REDIS_RATE_LIMIT_ENABLED !== "true") {
  errors.push("REDIS_RATE_LIMIT_ENABLED must be true in production");
}
if (process.env.RATE_LIMIT_TRUSTED_PROXY !== "true") {
  errors.push("RATE_LIMIT_TRUSTED_PROXY must be true only when ingress overwrites x-real-ip");
}
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? "";
if (!redisToken.trim()) errors.push("UPSTASH_REDIS_REST_TOKEN is required in production");
const redisRawUrl = process.env.UPSTASH_REDIS_REST_URL ?? "";
if (!redisRawUrl.trim()) {
  errors.push("UPSTASH_REDIS_REST_URL is required in production");
} else {
  try {
    const redisUrl = new URL(redisRawUrl);
    if (redisUrl.protocol !== "https:") errors.push("UPSTASH_REDIS_REST_URL must use HTTPS");
    if (!redisUrl.hostname || redisUrl.username || redisUrl.password) errors.push("UPSTASH_REDIS_REST_URL must be a valid HTTPS endpoint without embedded credentials");
  } catch {
    errors.push("UPSTASH_REDIS_REST_URL is not a valid URL");
  }
}

if (errors.length) {
  console.error("Production environment validation failed:");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log("Production environment validation passed. Secret values were not printed.");
