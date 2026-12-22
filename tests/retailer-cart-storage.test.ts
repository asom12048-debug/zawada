import { describe, expect, it } from "vitest";
import { retailerCartStorageKey, retailerCheckoutAttemptStorageKey, retailerReorderResultStorageKey } from "../src/lib/retailer-cart-storage";

describe("retailer browser storage isolation", () => {
  it("uses separate cart and checkout keys for each retailer account", () => {
    expect(retailerCartStorageKey("shop-a")).not.toBe(retailerCartStorageKey("shop-b"));
    expect(retailerCheckoutAttemptStorageKey("shop-a")).not.toBe(retailerCheckoutAttemptStorageKey("shop-b"));
    expect(retailerReorderResultStorageKey("shop-a")).not.toBe(retailerReorderResultStorageKey("shop-b"));
  });
});
