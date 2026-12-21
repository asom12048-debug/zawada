import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = "src/app/api";
function routes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return routes(path);
    return entry.isFile() && entry.name === "route.ts" ? [relative(root, path).replaceAll("\\", "/")] : [];
  });
}
const namespaces = new Set([
  "accountant", "admin", "auth", "catalog-gallery", "catalog-media", "driver", "field-shop-photo", "field-shops",
  "health", "internal", "orders", "products", "public-product-media", "retailer",
]);
const roleProtected = new Set(["accountant", "admin", "driver", "orders", "retailer"]);
const publicOrInternal = new Set(["auth", "health", "products", "public-product-media", "internal"]);
const handlerAuthorized = new Set(["catalog-gallery", "catalog-media", "field-shop-photo", "field-shops"]);

describe("complete API route authorization inventory", () => {
  it("requires every API route to belong to an explicitly reviewed namespace", () => {
    const discovered = routes(root);
    expect(discovered.length).toBeGreaterThan(0);
    const unknown = discovered.filter(path => !namespaces.has(path.split("/")[0]));
    expect(unknown, `New API namespaces need explicit authorization review: ${unknown.join(", ")}`).toEqual([]);
  });
  it("classifies every namespace as role-protected, public/internal, or handler-authorized", () => {
    for (const namespace of namespaces) {
      const classifications = [roleProtected, publicOrInternal, handlerAuthorized].filter(set => set.has(namespace));
      expect(classifications, `${namespace} needs exactly one security classification`).toHaveLength(1);
    }
  });
  it("requires an explicit handler authorization boundary in each legacy sensitive API", () => {
    const legacy = routes(root).filter(path => handlerAuthorized.has(path.split("/")[0]));
    for (const path of legacy) {
      const text = readFileSync(join(root, path), "utf8");
      // Direct guards or delegated helpers are both valid; a missing guard must be reviewed.
      expect(text, `${path} lacks an obvious handler-level authorization boundary`).toMatch(/requireRole|loadFieldShopDashboard|loadAgentShopTotals|currentFieldAgent|loadFieldShop|authorize/i);
    }
  });
});
