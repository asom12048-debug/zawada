import { defineCloudflareConfig } from "@opennextjs/cloudflare";

const config = {
  ...defineCloudflareConfig(),
  // scripts/cloudflare-build.mjs generates the Prisma client before this runs.
  buildCommand: "npx next build && node scripts/prepare-standalone.mjs",
};
export default config;
