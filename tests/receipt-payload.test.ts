import { describe, expect, it } from "vitest";
import { receiptLines } from "@/lib/receipt-payload";

const line = { productId: "p", lotNumber: "L1", expiresAt: "", acceptedQuantity: 5, rejectedQuantity: 0, unitCost: 2, rejectionReason: "" };

describe("receiptLines", () => {
  it("omits empty optional fields", () => {
    expect(receiptLines([line])[0]).toEqual({ productId: "p", lotNumber: "L1", acceptedQuantity: 5, rejectedQuantity: 0, unitCost: 2 });
  });
  it("sends the expiry date as a full datetime and keeps a real rejection reason", () => {
    const [sent] = receiptLines([{ ...line, expiresAt: "2030-01-31", rejectedQuantity: 1, rejectionReason: " تالف " }]);
    expect(sent).toMatchObject({ expiresAt: "2030-01-31T23:59:59.000Z", rejectionReason: "تالف" });
  });
});
