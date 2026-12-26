import type { NextConfig } from "next";
import { contentSecurityPolicy, securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Lets the Cloudflare bundler pick the workerd build of these packages.
  serverExternalPackages: ["@prisma/client", ".prisma/client"],
  webpack(config, { isServer }) {
    // Workers forbid compiling WebAssembly at runtime, so Prisma's .wasm import
    // reads the precompiled module loaded by cloudflare/worker.mjs (scripts/cloudflare-build.mjs).
    if (isServer && process.env.CLOUDFLARE_BUILD === "1") {
      config.externals = [({ request }: { request?: string }, done: (error?: null, result?: string) => void) =>
        request?.endsWith(".wasm?module") ? done(null, "var globalThis.__zawadaPrismaWasm") : done(), ...[config.externals].flat()];
    }
    return config;
  },
  async headers() {
    return [
      { source: "/:path*", headers: [...securityHeaders, { key: "Content-Security-Policy", value: contentSecurityPolicy }] },
      ...["/register", "/driver/shops"].map(source => ({ source, headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=(), usb=()" }] })),
    ];
  },
};
export default nextConfig;
