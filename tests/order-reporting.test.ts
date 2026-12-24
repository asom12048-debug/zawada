import { describe, expect, it } from "vitest";
import { NON_PURCHASING_ORDER_STATUSES } from "@/lib/order-reporting";

describe("non-purchasing order reporting policy", () => {
  it("keeps both terminal non-purchase states excluded from operational purchase metrics", () => {
    expect(NON_PURCHASING_ORDER_STATUSES).toEqual(["POSTPONED_CLOSED", "CANCELLED"]);
  });
});
