import { Client } from "pg";
import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { resolveMigrationDatabaseUrl } from "./database-env.mjs";

const connectionString = resolveMigrationDatabaseUrl();
if (!connectionString) throw new Error("ZAWADA_MIGRATION_DATABASE_URL is required, or use a local _test/_demo database in CI/development.");

const databaseUrl = new URL(connectionString);
const schema = databaseUrl.searchParams.get("schema") ?? "public";
if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) throw new Error("Invalid PostgreSQL schema identifier");
const quotedSchema = `"${schema.replaceAll('"', '""')}"`;
const migrationTable = `${quotedSchema}."_AppMigration"`;

const root = path.join(process.cwd(), "prisma", "migrations");
const entries = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
const local = await Promise.all(entries.map(async (name) => {
  const sql = await readFile(path.join(root, name, "migration.sql"), "utf8");
  return { name, checksum: createHash("sha256").update(sql).digest("hex") };
}));
if (new Set(local.map((item) => item.name)).size !== local.length) throw new Error("Duplicate migration directory detected");

const client = new Client({ connectionString, statement_timeout: 10_000, query_timeout: 12_000, application_name: "zawada-migration-preflight" });
await client.connect();
try {
  const identity = await client.query("SELECT current_user AS user, current_database() AS database, pg_is_in_recovery() AS replica, current_schema() AS schema");
  await client.query(`SET search_path TO ${quotedSchema}`);
  const selectedSchema = await client.query("SELECT current_schema() AS schema");
  if (selectedSchema.rows[0]?.schema !== schema) throw new Error(`Migration preflight schema mismatch: expected ${schema}`);
  const table = await client.query("SELECT to_regclass($1) AS name", [migrationTable]);
  let applied = [];
  if (table.rows[0]?.name) {
    const result = await client.query(`SELECT "name" FROM ${migrationTable} ORDER BY "name"`);
    applied = result.rows.map((row) => row.name);
  }
  const localNames = new Set(local.map((item) => item.name));
  const unknown = applied.filter((name) => !localNames.has(name));
  const pending = local.filter((item) => !applied.includes(item.name));
  if (unknown.length) throw new Error(`Database contains migrations absent from this release: ${unknown.join(", ")}`);
  console.log(JSON.stringify({ ok: true, database: identity.rows[0].database, user: identity.rows[0].user, schema, replica: identity.rows[0].replica, appliedCount: applied.length, pending: pending.map((item) => ({ name: item.name, checksum: item.checksum })) }, null, 2));
} finally { await client.end(); }
