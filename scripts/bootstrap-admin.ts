import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hash } from "bcryptjs";

// One-time, operator-run bootstrap. Never call this from a web route or a deployment hook.
const url = process.env.ZAWADA_DATABASE_URL;
const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const name = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
if (process.env.CONFIRM_ADMIN_BOOTSTRAP !== "YES") throw new Error("Explicit bootstrap confirmation required");
if (!url || (!url.startsWith("postgresql://") && !url.startsWith("postgres://"))) throw new Error("PostgreSQL ZAWADA_DATABASE_URL required");
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new Error("Valid admin email required");
if (!name || name.length > 100) throw new Error("Valid admin name required");
if (!password || password.length < 16 || password.length > 128) throw new Error("Admin password must contain 16-128 characters");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
async function main() {
  const passwordHash = await hash(password!, 12);
  await db.$transaction(async tx => {
    // SELECT returns a boolean rather than a PostgreSQL void type (unsupported by some drivers).
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(714201, 1) IS NULL AS acquired`;
    if (await tx.user.count({ where: { role: "ADMIN" } }) !== 0) throw new Error("Admin already exists; bootstrap refused");
    if (await tx.user.findUnique({ where: { email: email! } })) throw new Error("Email already belongs to an account; bootstrap refused");
    await tx.user.create({ data: { email: email!, name: name!, passwordHash, role: "ADMIN" } });
  });
  console.log("Initial administrator created. Credentials were not logged.");
}
main().catch(error => { console.error("Admin bootstrap failed:", error instanceof Error ? error.message : "unknown error"); process.exitCode = 1; }).finally(async () => { await db.$disconnect(); });
