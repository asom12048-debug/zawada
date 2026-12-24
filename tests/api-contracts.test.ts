import { describe, expect, it } from "vitest";
import { apiEnvelopeSchema, createOrderRequestSchema, productDtoSchema } from "@/contracts/api";

describe("shared API contracts", () => {
  it("rejects unknown order fields and invalid quantities", () => {
    expect(createOrderRequestSchema.safeParse({ items: [{ productId: "p1", quantity: 0 }], redeemCashback: false, idempotencyKey: crypto.randomUUID() }).success).toBe(false);
    expect(createOrderRequestSchema.safeParse({ items: [{ productId: "p1", quantity: 1 }], redeemCashback: false, idempotencyKey: crypto.randomUUID(), admin: true }).success).toBe(false);
  });

  it("rejects oversized order item collections", () => {
    const items = Array.from({ length: 10_001 }, () => ({ productId: "p1", quantity: 1 }));
    const result = createOrderRequestSchema.safeParse({
      items,
      redeemCashback: false,
      idempotencyKey: crypto.randomUUID(),
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some(issue => issue.code === "too_big" && issue.path[0] === "items")).toBe(true);
    }
  });

  it("validates strict success envelopes", () => {
    const schema = apiEnvelopeSchema(productDtoSchema.array());
    const result = schema.safeParse({ ok: true, data: [], requestId: crypto.randomUUID() });
    expect(result.success).toBe(true);
  });

  it("rejects malformed envelopes", () => {
    const schema = apiEnvelopeSchema(productDtoSchema.array());
    expect(schema.safeParse({ ok: true, data: [] }).success).toBe(false);
    expect(schema.safeParse({ ok: false, error: { code: "X", message: "x" }, requestId: "not-a-uuid" }).success).toBe(false);
  });
});
