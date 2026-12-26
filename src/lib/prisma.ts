import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { runtimeDatabaseUrl } from "@/lib/database-env";

// Cloudflare sockets cannot be shared between requests, so there the client is
// created once per request from the Hyperdrive binding.
type CloudflareContext = {
  env: { HYPERDRIVE?: { connectionString: string } };
  ctx: object;
};
const cloudflareContext = (): CloudflareContext => getCloudflareContext() as CloudflareContext;
const onCloudflare = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

function createClient(connectionString: string, pool: { max: number; maxUses?: number; idleTimeoutMillis?: number }) {
  const adapter = new PrismaPg({ connectionString, connectionTimeoutMillis: 3_000, statement_timeout: 3_000, ...pool });
  return new PrismaClient({ adapter });
}

function cloudflareClient(): PrismaClient {
  const perRequest = new WeakMap<object, PrismaClient>();
  return new Proxy({} as PrismaClient, {
    get(_target, property) {
      const context = cloudflareContext();
      const connectionString = context?.env.HYPERDRIVE?.connectionString;
      if (!context || !connectionString) throw new Error("HYPERDRIVE binding is required on Cloudflare");
      let client = perRequest.get(context.ctx);
      if (!client) perRequest.set(context.ctx, client = createClient(connectionString, { max: 2, maxUses: 1, idleTimeoutMillis: 100 }));
      const value = Reflect.get(client, property) as unknown;
      return typeof value === "function" ? value.bind(client) : value;
    },
  });
}

// Production runtime must opt in with a newly provisioned ZAWADA_DATABASE_URL.
// The legacy DATABASE_URL is accepted only for local development, tests, build and explicit local _test/_demo smoke runs.
function nodeClient(): PrismaClient {
  const productionRuntime = process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build";
  const connectionString = runtimeDatabaseUrl(process.env);
  if (!connectionString) {
    throw new Error(productionRuntime
      ? "ZAWADA_DATABASE_URL is required for production runtime; legacy DATABASE_URL is ignored."
      : "DATABASE_URL (local/test) or ZAWADA_DATABASE_URL is required");
  }
  const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
  const client = globalForPrisma.prisma ?? createClient(connectionString, { max: 10 });
  if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = client;
  return client;
}

export const prisma = onCloudflare ? cloudflareClient() : nodeClient();
