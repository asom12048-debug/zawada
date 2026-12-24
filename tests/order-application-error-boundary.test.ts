import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { OrderUseCaseError } from "@/modules/orders/application/order-errors";

const source = readFileSync("src/modules/orders/application/order-service.ts", "utf8");
const route = readFileSync("src/app/api/orders/route.ts", "utf8");

describe("orders application errors", () => {
  it("keeps HTTP and authorization errors out of application orchestration", () => {
    expect(source).not.toContain("HttpError");
    expect(source).not.toContain("@/lib/authorize");
    expect(source).toContain("OrderUseCaseError");
  });
  it("maps use-case errors at the HTTP adapter", () => {
    expect(route).toContain("mapOrderError(error)");
    expect(route).toContain("OrderCreationPolicyError");
    expect(route).toContain('isPrismaCode(error, "P2034")');
    expect(route).toContain("ORDER_CONFLICT_RETRY");
  });
  it("uses typed framework-independent errors", () => {
    const error = new OrderUseCaseError("INVALID_PRODUCT");
    expect(error.code).toBe("INVALID_PRODUCT");
    expect(error.name).toBe("OrderUseCaseError");
  });
});
