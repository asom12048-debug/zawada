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
const legacy = new Set(["account", "catalog-gallery", "catalog-media", "field-shop-photo", "field-shops"]);

// Explicit, reviewed delegation: this service calls requireRole before any database write.
// Do not broaden this exception to other routes without reviewing their service code.
const delegatedGuards = new Map([["accountant/receivable-payments/route.ts", {
  service: "src/lib/accounting-receivables.ts",
  entry: "recordReceivablePayment",
}]]);

describe("API mutation authorization inventory", () => {
  it("classifies every route, including nested and dynamic routes", () => {
    const all = routes(root);
    expect(all.length).toBeGreaterThan(0);
    for (const path of all) {
      const namespace = path.split("/")[0];
      expect(protectedNamespaces.has(namespace) || publicOrSpecial.has(namespace) || legacy.has(namespace), `Unreviewed API route: ${path}`).toBe(true);
    }
  });

  it("requires explicit or reviewed delegated authorization in mutating handlers", () => {
    for (const path of routes(root)) {
      const namespace = path.split("/")[0];
      const code = readFileSync(join(root, path), "utf8");
      if (!/export\s+(?:async\s+)?function\s+(?:POST|PUT|PATCH|DELETE)\b/.test(code)) continue;
      if (namespace === "auth") continue;
      if (/requireRole\s*\(|getServerSession\s*\(|currentFieldAgent\s*\(|authorize\s*\(/.test(code)) continue;
      const delegation = delegatedGuards.get(path);
      expect(delegation, `Mutating API needs a reviewed authorization guard: ${path}`).toBeDefined();
      if (!delegation) continue;
      expect(code).toContain(`await ${delegation.entry}(`);
      const service = readFileSync(delegation.service, "utf8");
      expect(service).toMatch(new RegExp(`export\\s+async\\s+function\\s+${delegation.entry}\\s*\\([^)]*\\)\\s*\\{\\s*const\\s+session\\s*=\\s*await\\s+requireRole\\s*\\(`));
    }
  });
});
