import { Client } from "pg";

if (process.env.CI !== "true") throw new Error("This helper is restricted to CI");
const migrationUrl = process.env.ZAWADA_MIGRATION_DATABASE_URL;
const runtimeUrl = process.env.ZAWADA_DATABASE_URL;
if (!migrationUrl || !runtimeUrl) throw new Error("ZAWADA_MIGRATION_DATABASE_URL and ZAWADA_DATABASE_URL are required");
const migration = new URL(migrationUrl);
const runtime = new URL(runtimeUrl);
if (!["localhost", "127.0.0.1"].includes(migration.hostname) || !["localhost", "127.0.0.1"].includes(runtime.hostname)) throw new Error("CI role provisioning is restricted to local disposable PostgreSQL");
if (runtime.username !== "zawada_app") throw new Error("Unexpected CI runtime role");

const mode = process.argv[2];
if (!new Set(["bootstrap", "grant", "verify"]).has(mode)) throw new Error("Expected bootstrap, grant, or verify mode");

if (mode === "verify") {
  const client = new Client({ connectionString: runtimeUrl, application_name: "zawada-runtime-role-verification" });
  await client.connect();
  try {
    const result = await client.query("SELECT current_user AS user, current_database() AS database");
    if (result.rows[0]?.user !== "zawada_app") throw new Error("Runtime connection did not use zawada_app");
    console.log(`Runtime role verified for database ${result.rows[0].database}.`);
  } finally { await client.end(); }
  process.exit(0);
}

const client = new Client({ connectionString: migrationUrl, application_name: "zawada-ci-role-provisioning" });
await client.connect();
try {
  if (mode === "bootstrap") {
    const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'zawada_app'");
    if (!exists.rowCount) await client.query("CREATE ROLE zawada_app LOGIN PASSWORD 'local-ci-only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION");
    await client.query("GRANT CONNECT ON DATABASE zawada_preflight TO zawada_app");
    console.log("Created isolated CI runtime role.");
  } else {
    await client.query("GRANT USAGE ON SCHEMA public TO zawada_app");
    await client.query("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO zawada_app");
    await client.query("GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO zawada_app");
    await client.query("ALTER DEFAULT PRIVILEGES FOR ROLE zawada_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO zawada_app");
    await client.query("ALTER DEFAULT PRIVILEGES FOR ROLE zawada_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO zawada_app");
    console.log("Granted runtime-only privileges to the CI application role.");
  }
} finally { await client.end(); }
