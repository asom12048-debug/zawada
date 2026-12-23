import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const apiRoot = join(process.cwd(), "src/app/api");

function routeFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? routeFiles(path) : name === "route.ts" ? [path] : [];
  });
}

function usesVerifiedReservationDelegate(path: string, source: string): boolean {
  if (path !== "src/app/api/admin/warehouse/orders/[orderId]/reserve/route.ts") return false;
  if (!source.includes('from "@/modules/inventory/infrastructure/unified-orders-route-cutover"')) return false;
  if (!/return\s+await\s+reserveViaUnifiedOrdersRoute\(request,/.test(source)) return false;
  const delegate = readFileSync(join(process.cwd(), "src/modules/inventory/infrastructure/unified-orders-route-cutover.ts"), "utf8");
  // Verify both success and failure paths use the tracked response helpers with the original request.
  return delegate.includes("apiSuccess(") && delegate.includes("apiErrorResponse(")
    && /apiSuccess\([\s\S]*?\{ request \}\)/.test(delegate)
    && /apiErrorResponse\([\s\S]*?\{ request \}\)/.test(delegate);
}

describe("API route response contract", () => {
  for (const file of routeFiles(apiRoot)) {
    const path = relative(process.cwd(), file).replaceAll("\\", "/");
    if (path.includes("/auth/[...nextauth]/")) continue;

    it(`${path} يمرر معرف التتبع أو يستخدم عقد الاستجابة الموحد`, () => {
      const source = readFileSync(file, "utf8");
      const isFileResponse = source.toLowerCase().includes("content-disposition");
      const isHealthResponse = path.endsWith("api/health/route.ts");
      const usesUnifiedSuccess = source.includes("apiSuccess(");
      const usesRequestId = source.includes("requestId(") || source.toLowerCase().includes("x-request-id");
      const usesTrackedImage = source.includes('from "@/lib/image-response"') && /\bimageResponse\(request,/.test(source) && /\bmissingImage\(request\)/.test(source);
      const usesReservationDelegate = usesVerifiedReservationDelegate(path, source);
      expect(usesUnifiedSuccess || usesRequestId || usesTrackedImage || isFileResponse || isHealthResponse || usesReservationDelegate).toBe(true);
      if (source.includes("apiError(")) expect(source).not.toMatch(/apiError\((error|e)\)\s*[;}]/);
    });
  }
});
