import { describe, expect, it } from "vitest";
import { ORDER_TRACKING_RANK } from "../src/lib/order-tracking";

describe("retailer order tracking progress", () => {
  it("marks both cash and credit deliveries as completed", () => {
    expect(ORDER_TRACKING_RANK.DELIVERED_PAID).toBe(2);
    expect(ORDER_TRACKING_RANK.DELIVERED_CREDIT).toBe(2);
  });

  it("keeps postponed/closed and cancelled orders outside delivery progress", () => {
    expect(ORDER_TRACKING_RANK.POSTPONED_CLOSED).toBe(0);
    expect(ORDER_TRACKING_RANK.CANCELLED).toBe(0);
  });
});
