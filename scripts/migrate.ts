import { Client } from "pg";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { resolveMigrationDatabaseUrl } from "./database-env.mjs";

const connectionString = resolveMigrationDatabaseUrl();
if (!connectionString) throw new Error("ZAWADA_MIGRATION_DATABASE_URL is required, or use a local _test/_demo database in CI/development.");

const url = new URL(connectionString);
const schema = url.searchParams.get("schema") ?? "public";
// The pg driver does not interpret Prisma's `schema` URL parameter as a
// PostgreSQL search_path. Explicitly select the same schema for migrations.
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) throw new Error("Invalid PostgreSQL schema identifier");
const client = new Client({ connectionString });
await client.connect();
try {
  await client.query(`SET search_path TO "${schema.replaceAll('"', '""')}"`);
  const current = await client.query<{ current_schema: string | null }>("SELECT current_schema() AS current_schema");
  if (current.rows[0]?.current_schema !== schema) throw new Error(`Migration schema mismatch: expected ${schema}`);
  await client.query(`CREATE TABLE IF NOT EXISTS "_AppMigration" (
    "name" TEXT PRIMARY KEY,
    "appliedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  const root = path.join(process.cwd(), "prisma", "migrations");
  const entries = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const name of entries) {
    const exists = await client.query('SELECT 1 FROM "_AppMigration" WHERE "name" = $1', [name]);
    if (exists.rowCount) continue;
    const sql = await readFile(path.join(root, name, "migration.sql"), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query('INSERT INTO "_AppMigration" ("name") VALUES ($1)', [name]);
      await client.query("COMMIT");
      console.log(`Applied migration: ${name}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
} finally {
  await client.end();
}
