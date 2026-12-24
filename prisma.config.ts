import "dotenv/config";
import { defineConfig } from "prisma/config";
import { resolvePrismaConfigDatabaseUrl } from "./scripts/database-env.mjs";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: resolvePrismaConfigDatabaseUrl(),
  },
});
