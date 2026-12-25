// Builds the Cloudflare bundle. Prisma needs a workerd-specific client there, so the
// generator runtime is set for this build only and the Node client is restored after.
import { execSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const schemaPath = "prisma/schema.prisma";
const marker = 'output   = "../src/generated/prisma"';
const run = command => execSync(command, { stdio: "inherit" });

run("npm run db:schema:merge");
const schema = readFileSync(schemaPath, "utf8");
if (!schema.includes(marker)) throw new Error("Prisma generator block changed; update scripts/cloudflare-build.mjs");
try {
  writeFileSync(schemaPath, schema.replace(marker, `${marker}\n  runtime  = "cloudflare"`));
  run("node scripts/prisma-client.mjs generate");
  // Imported by cloudflare/worker.mjs; kept outside the client that is restored below.
  mkdirSync(".cloudflare", { recursive: true });
  copyFileSync("src/generated/prisma/internal/query_compiler_fast_bg.wasm", ".cloudflare/query_compiler.wasm");
  process.env.CLOUDFLARE_BUILD = "1";
  run("npx opennextjs-cloudflare build");
  // Hashed build assets never change, so browsers may cache them indefinitely.
  writeFileSync(".open-next/assets/_headers", "/_next/static/*\n  Cache-Control: public,max-age=31536000,immutable\n");
} finally {
  writeFileSync(schemaPath, schema);
  run("node scripts/prisma-client.mjs generate");
}
