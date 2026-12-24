const required = ["ZAWADA_DATABASE_URL", "ZAWADA_MIGRATION_DATABASE_URL", "AUTH_SECRET", "AUTH_TRUST_HOST"];
const errors = [];

const retiredEnvironmentNames = [
  "DATABASE_URL",
  "MIGRATION_DATABASE_URL",
  "NEXTAUTH_SECRET",
  "REDIS_RATE_LIMIT_ENABLED",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "TWILIO_VERIFY_REGISTER_SID",
  "TWILIO_VERIFY_RESET_SID",
  "TWILIO_VERIFY_API_KEY",
  "TWILIO_VERIFY_API_SECRET",
  "PASSWORD_RESET_RESEND_API_KEY",
  "PASSWORD_RESET_FROM",
  "PASSWORD_RESET_ORIGIN",
  "PRISMA_ENGINES_MIRROR",
  "PRISMA_ENGINES_CHECKSUM_IGNORE_MISSING",
];
for (const name of retiredEnvironmentNames) {
  if (process.env[name]?.trim()) errors.push(`${name} is retired; remove it from the production secret store.`);
}
if (process.env.RETAILER_VERIFICATION_MODE === "twilio") errors.push("RETAILER_VERIFICATION_MODE=twilio is retired; no legacy SMS provider may be enabled.");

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
    if (runtime && ["postgres", "root", "admin"].includes(url.username.toLowerCase())) errors.push("ZAWADA_DATABASE_URL must not use a superuser-style application account");
    const sslMode = url.searchParams.get("sslmode");
    const insecureForThisUrl = ciInsecureAllowed && localHosts.has(url.hostname);
    if (!insecureForThisUrl && !["require", "verify-ca", "verify-full"].includes(sslMode ?? "")) {
      errors.push(`${name} must require TLS using sslmode=require, verify-ca, or verify-full`);
    }
    if (ciInsecureAllowed && !localHosts.has(url.hostname)) errors.push("ALLOW_INSECURE_DATABASE may only target local disposable PostgreSQL");
    const database = decodeURIComponent(url.pathname.replace(/^\\//, ""));
    const schema = url.searchParams.get("schema") ?? "public";
    if (!database) errors.push(`${name} must specify a database name`);
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) errors.push(`${name} has an invalid PostgreSQL schema identifier`);
    return {
      url,
      target: {
        host: url.hostname.toLowerCase(),
        port: url.port || "5432",
        database,
        schema,
      },
    };
  } catch {
    errors.push(`${name} is not a valid URL`);
    return null;
  }
}

const runtime = validateDatabaseUrl("ZAWADA_DATABASE_URL", process.env.ZAWADA_DATABASE_URL, { runtime: true });
const migration = validateDatabaseUrl("ZAWADA_MIGRATION_DATABASE_URL", process.env.ZAWADA_MIGRATION_DATABASE_URL);
if (runtime && migration) {
  if (runtime.url.username === migration.url.username) {
    errors.push("ZAWADA_DATABASE_URL and ZAWADA_MIGRATION_DATABASE_URL must use different database roles");
  }
  const sameTarget = Object.keys(runtime.target).every((key) => runtime.target[key] === migration.target[key]);
  if (!sameTarget) {
    errors.push("ZAWADA_DATABASE_URL and ZAWADA_MIGRATION_DATABASE_URL must target the same host, port, database, and schema");
  }
}

// Production middleware fails closed for authentication and API mutations unless
// a shared distributed rate limiter is enabled behind an explicitly trusted ingress.
if (process.env.DISTRIBUTED_RATE_LIMIT_ENABLED !== "true") {
  errors.push("DISTRIBUTED_RATE_LIMIT_ENABLED must be true in production");
}
if (process.env.RATE_LIMIT_TRUSTED_PROXY !== "true") {
  errors.push("RATE_LIMIT_TRUSTED_PROXY must be true only when ingress overwrites x-real-ip");
}
const providerToken = process.env.DISTRIBUTED_RATE_LIMIT_REST_TOKEN ?? "";
if (!providerToken.trim()) errors.push("DISTRIBUTED_RATE_LIMIT_REST_TOKEN is required in production");
const providerRawUrl = process.env.DISTRIBUTED_RATE_LIMIT_REST_URL ?? "";
if (!providerRawUrl.trim()) {
  errors.push("DISTRIBUTED_RATE_LIMIT_REST_URL is required in production");
} else {
  try {
    const providerUrl = new URL(providerRawUrl);
    if (providerUrl.protocol !== "https:") errors.push("DISTRIBUTED_RATE_LIMIT_REST_URL must use HTTPS");
    if (!providerUrl.hostname || providerUrl.username || providerUrl.password) errors.push("DISTRIBUTED_RATE_LIMIT_REST_URL must be a valid HTTPS endpoint without embedded credentials");
  } catch {
    errors.push("DISTRIBUTED_RATE_LIMIT_REST_URL is not a valid URL");
  }
}

if (errors.length) {
  console.error("Production environment validation failed:");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log("Production environment validation passed. Secret values were not printed.");
