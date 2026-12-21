import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = "src/app/api";
function routes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? routes(path) : entry.isFile() && entry.name === "route.ts" ? [relative(root, path).replaceAll("\\", "/")] : [];
  });
}
const protectedNamespaces = new Set(["admin", "accountant", "driver", "retailer", "orders"]);
const publicOrSpecial = new Set(["auth", "health", "products", "public-product-media", "internal"]);
const legacy = new Set(["catalog-gallery", "catalog-media", "field-shop-photo", "field-shops"]);

// This audit intentionally fails on new API namespaces or new mutating handlers
// without a recognized server-side authorization boundary. It is not a substitute
// for cross-tenant integration tests for each newly introduced mutation.
describe("API mutation authorization inventory", () => {
  it("classifies every route, including nested and dynamic routes", () => {
    const all = routes(root);
    expect(all.length).toBeGreaterThan(0);
    for (const path of all) {
      const namespace = path.split("/")[0];
      expect(protectedNamespaces.has(namespace) || publicOrSpecial.has(namespace) || legacy.has(namespace), `Unreviewed API route: ${path}`).toBe(true);
    }
  });

  it("requires explicit authorization in mutating handlers outside the auth provider", () => {
    for (const path of routes(root)) {
      const namespace = path.split("/")[0];
      const code = readFileSync(join(root, path), "utf8");
      if (!/export\s+(?:async\s+)?function\s+(?:POST|PUT|PATCH|DELETE)\b/.test(code)) continue;
      if (namespace === "auth") continue;
      expect(code, `Mutating API needs a reviewed authorization guard: ${path}`).toMatch(/requireRole\s*\(|getServerSession\s*\(|currentFieldAgent\s*\(|authorize\s*\(/);
    }
  });
});
