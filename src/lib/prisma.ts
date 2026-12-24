import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { runtimeDatabaseUrl } from "@/lib/database-env";

// Production runtime must opt in with a newly provisioned ZAWADA_DATABASE_URL.
// The legacy DATABASE_URL is accepted only for local development, tests, build and explicit local _test/_demo smoke runs.
const productionRuntime = process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build";
const connectionString = runtimeDatabaseUrl(process.env);
if (!connectionString) {
  throw new Error(productionRuntime
    ? "ZAWADA_DATABASE_URL is required for production runtime; legacy DATABASE_URL is ignored."
    : "DATABASE_URL (local/test) or ZAWADA_DATABASE_URL is required");
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const adapter = new PrismaPg({
  connectionString,
  connectionTimeoutMillis: 3_000,
  statement_timeout: 3_000,
  max: 10,
});

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
